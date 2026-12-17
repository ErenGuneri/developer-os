const frame = document.querySelector("iframe");
const result = document.querySelector("#result");
const checks = [];
function check(condition, message) {
    if (!condition) throw new Error(message);
    checks.push(message);
}
const tick = () => new Promise(requestAnimationFrame);

async function checkStartup() {
    const mount = new URLSearchParams(location.search).get("mount") ?? "";
    const open = query => new Promise(resolve => {
        frame.onload = resolve;
        frame.src = `${mount}/index.html${query}`;
    });
    const waitFor = async condition => {
        const deadline = performance.now() + 10000;
        while (!condition() && performance.now() < deadline) await tick();
        return condition();
    };

    await open("");
    const win = frame.contentWindow;
    const doc = frame.contentDocument;
    const root = doc.documentElement;
    const mobileMain = `${mount}/js/mobile/main.js`;
    const reduced = win.matchMedia("(prefers-reduced-motion: reduce)").matches;
    check(await waitFor(() => doc.querySelector("main:not([inert])")), "canonical mobile mounts a ready shell");
    check(doc.querySelectorAll(".node[data-id]").length === 6 && !doc.querySelector("#lab, #desktop-launcher"),
        "canonical mobile mounts the six root nodes and its own shell");
    if (!reduced) {
        check(root.dataset.mobileBoot === "active", "canonical mobile starts the real intro");
        doc.querySelector("#skip-mobile-boot").click();
        check(!root.dataset.mobileBoot && !doc.querySelector(".level").inert, "canonical mobile skip unlocks the live scene");
    } else check(!root.dataset.mobileBoot, "canonical mobile reduced motion bypasses the intro");

    const resources = win.performance.getEntriesByType("resource");
    const requests = resources.map(entry => new URL(entry.name).pathname);
    const engineRequests = resources.filter(entry => new URL(entry.name).pathname === mobileMain);
    check(engineRequests.length > 0 && engineRequests.filter(entry => entry.transferSize > 0).length <= 1,
        "mobile engine preload and import transfer at most once");
    check(!requests.some(path => /\/js\/(?:main\.js|desktop\/|local\/)|desktop-shell|\/vendor\/three\/|\.glb$|CreatureShowcase/.test(path)),
        "mobile startup leaves desktop and 3D dependencies unloaded");
    for (const file of ["mobile-shell.html", "css/application-ui.css", "css/mobile-playground.css"]) {
        check(resources.filter(entry => new URL(entry.name).pathname === `${mount}/${file}` && entry.transferSize > 0).length <= 1,
            `${file} transfers at most once during startup`);
    }

    await open("?boot=off");
    check(await waitFor(() => frame.contentDocument.querySelector(".level:not([inert])")) &&
        !frame.contentDocument.documentElement.dataset.mobileBoot, "canonical mobile boot=off mounts the settled network");
}

async function test() {
    await new Promise(resolve => {
        frame.onload = resolve;
        frame.src = "../mobile-playground.html?boot=off";
    });
    const win = frame.contentWindow, doc = win.document;
    const load = win.Function("url", "return import(url)");
    await load(new URL("../js/mobile/entry.js", import.meta.url).href);
    const { network: app } = await load(new URL("../js/mobile/main.js", import.meta.url).href);
    const root = app.current;
    const rootCamera = { ...app.field.camera };
    const surface = doc.querySelector("#surface");
    const byId = id => doc.getElementById(id);
    const setControl = (name, value) => {
        const input = doc.querySelector(`[name="${name}"]`);
        input.value = value;
        input.dispatchEvent(new win.Event("input"));
        return input;
    };
    const settled = async () => {
        // The handoff and reverse camera take 2.05s even above 175 Hz.
        const until = performance.now() + 10000;
        while ((app.transition || app.showcase?.returned) && performance.now() < until) await tick();
        check(!app.transition && !app.showcase?.returned, "camera settled");
    };
    const resize = async (w, h) => {
        frame.style.width = w + "px";
        frame.style.height = h + "px";
        await tick();
        await tick();
        await tick();
    };
    check(!win.performance.getEntriesByType("resource").some(r => /vendor|glb|WindowManager|PointCloudCanvas/i.test(r.name)),
        "mobile loads no desktop manager or 3D runtime");
    check(root.nodes.every(n => n.button instanceof win.HTMLButtonElement), "semantic nodes");
    root.hub.click();
    check(app.current === root && root.hub.tabIndex === -1 && byId("back").hidden, "root core has no parent action");
    check(root.nodes.every(({ button }) => {
        const dots = [...button.querySelectorAll(".node-outline circle")];
        return dots.length === 48 && ["cx", "cy"].every(axis =>
            ["8", "92"].every(edge => dots.filter(dot => dot.getAttribute(axis) === edge).length === 13));
    }), "node outlines include four explicit edges and shared corners");
    check(app.settings.layout === "Constellation" && app.settings.accentRendering === "Soft Glow",
        "Constellation and Soft Glow are initial defaults");
    if (location.search.includes("constellation")) {
        await testConstellation(app, root, doc, surface, resize, settled, setControl);
        return;
    }
    setControl("layout", "Orbit");
    for (const [w, h] of [[320,568], [360,800], [390,844], [430,932], [568,320], [844,390]]) {
        await resize(w, h);
        const rect = surface.getBoundingClientRect();
        check(rect.height === h && rect.top === 0 && doc.querySelector("header").getBoundingClientRect().bottom < rect.bottom,
            "HUD overlays full-height field");
        check(doc.documentElement.scrollWidth === w && rect.width === app.width, `${w}×${h} fitted`);
        const canvas = surface.querySelector("canvas");
        check(canvas.width * canvas.height < 1803000 && app.field.points.length <= 3200, "bounded canvas and field");
        for (let i = 0; i < 24; i++) {
            root.angle = i * Math.PI / 12;
            root.time = i * 0.42;
            app.update(0);
            app.render();
            const boxes = [root.hub, root.status, ...doc.querySelector("header").children]
                .map(element => element.getBoundingClientRect());
            for (const node of root.nodes) {
                const button = node.button.getBoundingClientRect();
                if (button.width < 43.99 || Math.abs(button.left + button.width / 2 - rect.x - node.x) > 0.1 ||
                    Math.abs(button.top + button.height / 2 - rect.y - node.y) > 0.1) throw Error("button and line anchor differ");
                const pair = [button, node.button.querySelector("span").getBoundingClientRect()];
                for (const box of pair) {
                    if (box.x < rect.x || box.y < rect.y || box.right > rect.right || box.bottom > rect.bottom ||
                        boxes.some(b => box.x < b.right && b.x < box.right && box.y < b.bottom && b.y < box.bottom)) {
                        throw Error(`clipping/overlap at ${w}×${h}, step ${i}, ${node.item.id}`);
                    }
                }
                boxes.push(...pair);
            }
        }
        check(true, "full turn in 15° steps, label and target bounds, shared centers");
    }
    await resize(390, 844);
    const first = root.nodes[0], x = first.x;
    app.update(0.25);
    check(app.reduced ? first.x === x : first.x !== x, "deterministic drift respects motion preference");
    const dot = app.field.points[40];
    const home = dot.homeX;
    app.field.ripple(home - 14, dot.homeY);
    app.update(0.04);
    check(dot.homeX === home && (app.reduced ? dot.x === home : dot.x > home), "ripple respects motion and preserves home");
    for (let i = 0; i < 6; i++) app.field.ripple(0, 0);
    check(app.field.waves.length === 3, "bounded wave queue");
    const angle = root.angle;
    first.button.click();
    first.button.click();
    check(app.history.length === 1, "repeated activation cannot stack transitions");
    if (!app.reduced) {
        app.update(0.27);
        app.render();
        const { child, parent } = app.transition;
        const { project } = await load(new URL("../js/mobile/network.js", import.meta.url).href);
        const camera = project(parent, child, app.transition.progress, app.settings);
        const origin = surface.getBoundingClientRect();
        const a = first.button.getBoundingClientRect();
        check(child.hub === first.button && Math.abs(origin.x + camera.x - a.x - a.width / 2) < 0.1 &&
            Math.abs(origin.y + camera.y - a.y - a.height / 2) < 0.1, "selected button becomes child origin");
        check(!child.element.style.opacity && !parent.element.style.opacity &&
            camera.zoom > 1 && camera.expansion < 1, "approach projects peers without blending worlds");
        check(app.field.camera.zoom > 1 && app.field.camera.zoom < 1.35, "background magnifies during approach");
        // Headless tabs may all remain visible. Exercise the visibility handler deterministically.
        Object.defineProperty(doc, "hidden", { configurable: true, value: true });
        doc.dispatchEvent(new win.Event("visibilitychange"));
        const p = app.transition.progress;
        await tick();
        await tick();
        check(app.frame === 0 && app.transition.progress === p, "hidden document cancels RAF and freezes approach");
        delete doc.hidden;
        doc.dispatchEvent(new win.Event("visibilitychange"));
        await tick();
        check(byId("back").hidden, "network transitions use the promoted core");
        app.transition.progress = 0.8;
        app.render();
        child.hub.click();
        child.hub.click();
        await settled();
        check(app.current === root && root.angle === angle, "interrupted approach restored original world");
        check(Object.keys(rootCamera).every(key => rootCamera[key] === app.field.camera[key]),
            "interrupted approach retraces the background camera");
        first.button.click();
        const entering = app.transition;
        entering.progress = 1;
        app.render();
        const endpoint = { ...app.field.camera };
        app.update(0);
        app.render();
        check(Object.keys(endpoint).every(key => endpoint[key] === app.field.camera[key]),
            "transition completion retains the grid phase and zoom");
    }
    await settled();
    const projects = app.current;
    check(projects.hub.getAttribute("aria-label") === "Back to Root network" &&
        Number(projects.hub.style.getPropertyValue("--return")) === 1 &&
        byId("back").hidden && projects.status.textContent === "Projects07 nodes",
        "Projects shows the interactive arrow core and local status");
    const projectsCamera = { ...app.field.camera };
    check(projectsCamera.zoom === 1.35, "persistent Projects magnification");
    app.field.ripple(130, 160);
    const wave = app.field.waves.at(-1);
    check(Math.abs(wave.x * projectsCamera.zoom + projectsCamera.x - 130) < 0.0001 &&
        Math.abs(wave.y * projectsCamera.zoom + projectsCamera.y - 160) < 0.0001,
        "zoomed ripple maps back to the touched screen point");
    check(projects.item.id === "projects" && projects.nodes.length === 7, "Projects child network");
    const lumi = projects.nodes[0];
    check(projects.hub === first.button && first.button.isConnected && first.artwork.isConnected, "same Projects icon");
    for (const [w, h] of [[320,568], [390,844], [568,320]]) {
        await resize(w, h);
        for (let i = 0; i < 24; i++) {
            projects.angle = i * Math.PI / 12;
            projects.time = i * 0.42;
            app.update(0);
            app.render();
            const hud = [projects.status, ...doc.querySelector("header").children].map(el => el.getBoundingClientRect());
            for (const { button } of projects.nodes) {
                for (const el of [button, button.querySelector("span")]) {
                    const r = el.getBoundingClientRect();
                    if (hud.some(b => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)) {
                        throw Error(`Projects HUD overlap at ${w}×${h}, step ${i}`);
                    }
                }
            }
        }
    }
    await resize(390, 844);
    check(true, "rotating Projects nodes clear the HUD and core status");
    check(!win.performance.getEntriesByType("resource").some(r => /vendor|glb|PointCloudCanvas/i.test(r.name)),
        "overview networks require no Three or GLB");
    check(lumi.artwork.querySelectorAll("circle").length === 320 &&
        lumi.artwork.querySelector('[fill="#2585ff"]') && lumi.artwork.querySelector('[fill="#ff9500"]'),
        "real two-color Lumiraptor artwork");
    projects.angle = 1.23;
    projects.nodes[0].button.click();
    await resize(844, 390);
    await settled();
    check(app.current.item.id === "space-odyssey" && doc.querySelector(".leaf"), "resized individual project");
    check(Math.abs(app.field.camera.zoom - 1.8225) < 0.0001, "deeper magnification accumulates across resize");
    const sc = app.showcase;
    const wait = async predicate => {
        const until = performance.now() + 18000;
        while (!predicate()) {
            if (sc.error || performance.now() > until) throw Error(sc.error ?? "showcase timed out at " + sc.phase);
            await tick();
        }
    };
    check(app.current.hub === lumi.button && sc.artwork === lumi.artwork, "one shared node in detail");
    await wait(() => sc.phase === "model");
    const view = sc.view, pool = view.model;
    check(view.external && view.dpr <= 1.5 && view.settings.count === 3000 && view.settings.zoom === 1.65 &&
        view.cycle.current === "lumiraptor" && view.cycle.hold.lumiraptor === 8 && view.cycle.hold.skywhale === 8,
        "external shared creature runtime and mobile budget");
    check(lumi.artwork.style.visibility === "hidden" && !view.presentationHidden, "3D takes ownership of the symbol");
    // Keep the real cycle from advancing during the scroll checks on slow renderers.
    view.cycle.configure({ paused: true });
    const { detail, article, pane } = app.current;
    const scroll = async fraction => {
        article.scrollTop = fraction * detail.range;
        await tick();
        await tick();
        await tick();
    };
    const canvas = pane.querySelector("canvas");
    for (const [w, h] of [[320,568], [360,800], [390,844], [430,932], [568,320], [844,390]]) {
        await resize(w, h);
        await scroll(0);
        const start = pane.getBoundingClientRect();
        const backing = [canvas.width, canvas.height];
        let previous = start;
        let copyY = detail.copy.getBoundingClientRect().top;
        for (const fraction of [0.25, 0.5, 0.75, 1]) {
            await scroll(fraction);
            const pose = pane.getBoundingClientRect();
            const heading = detail.heading.getBoundingClientRect();
            const credits = detail.copy.getBoundingClientRect();
            const jump = detail.jump.getBoundingClientRect();
            const target = doc.elementFromPoint(jump.x + jump.width / 2, jump.y + jump.height / 2);
            if (Math.abs(detail.progress - fraction) > 0.01 || pose.width >= previous.width ||
                pose.x + pose.width / 2 >= previous.x + previous.width / 2 ||
                pose.y + pose.height / 2 >= previous.y + previous.height / 2 ||
                credits.top >= copyY || heading.bottom > credits.top + 10 || !detail.jump.contains(target)) {
                throw Error(`detail geometry or hit target at ${w}×${h}, ${fraction}`);
            }
            previous = pose;
            copyY = credits.top;
        }
        check(previous.width >= start.width * 0.4 && canvas.width === backing[0] && canvas.height === backing[1] &&
            view.model === pool && !view.presentationHidden, `${w}×${h} dock, rising credits and stable backing`);
        article.scrollTop = article.scrollHeight;
        await tick();
        const license = detail.copy.querySelector('a[href="https://creativecommons.org/licenses/by/4.0/"]');
        check(license.getBoundingClientRect().bottom <= article.getBoundingClientRect().bottom,
            "last attribution link reachable");
        await scroll(0.5);
        await scroll(0);
        check(detail.progress === 0 && pane.getBoundingClientRect().width === start.width, "reverse restores showcase");
    }
    detail.jump.click();
    await wait(() => detail.progress === 1);
    check(detail.jump.getAttribute("aria-label") === "Return to showcase" && detail.fade.playState === "running",
        "native jump switches direction and signals scroll");
    await detail.fade.finished;
    check(win.getComputedStyle(detail.mark).opacity === "0", "indicator fades without scrolling");
    await resize(390, 844);
    const dock = pane.getBoundingClientRect(), symbol = lumi.button.getBoundingClientRect();
    check(detail.progress === 1 && Math.abs(dock.x + dock.width / 2 - symbol.x - symbol.width / 2) < 0.1 &&
        Math.abs(dock.y + dock.height / 2 - symbol.y - symbol.height / 2) < 0.1, "docked SVG anchor follows rotation");
    if (!app.reduced) {
        view.cycle.configure({ paused: false });
        for (const key of ["skywhale", "lumiraptor"]) {
            for (let i = 0; i < 162; i++) sc.update(0.05);
            await wait(() => view.cycle.current === key);
            check(view.presentation.transition?.duration === 2.3, key + " Orbit timing");
            for (let i = 0; i < 47; i++) sc.update(0.05);
            check(!view.presentation.transition && view.model === pool && view.presentation.source === sc.sources.get(key),
                key + " settled on the same pool");
        }
        check(sc.sources.size === 2 && !sc.loads.size, "bounded two-source cache");
    } else {
        check(!view.cycle.enabled && !sc.handoff && sc.sources.size === 1, "static reduced presentation");
    }
    Object.defineProperty(doc, "hidden", { value: true, configurable: true });
    doc.dispatchEvent(new win.Event("visibilitychange"));
    const time = view.animated.time;
    await tick();
    await tick();
    check(!app.frame && !view.gpu && view.animated.time === time, "hidden model drops GPU and stops");
    delete doc.hidden;
    doc.dispatchEvent(new win.Event("visibilitychange"));
    await tick();
    byId("back").click();
    if (!app.reduced) check(sc.handoff?.goal === 0, "particle return precedes reverse camera");
    await settled();
    check(lumi.artwork.isConnected && !lumi.artwork.style.visibility && !view.visible && !view.gpu,
        "original lightweight node restored with GPU released");
    lumi.button.click();
    await settled();
    await wait(() => sc.phase === "model" || sc.phase === "handoff");
    check(article.scrollTop === 0 && detail.progress === 0, "reopen starts at the showcase");
    check(sc.view === view && view.model === pool && doc.querySelectorAll(".projects-creature-canvas").length === 1,
        "reopen reuses a single renderer and pool");
    byId("back").click();
    await settled();
    check(app.current === projects && app.current.angle === 1.23, "child orientation restored");
    check(Object.keys(projectsCamera).every(key => projectsCamera[key] === app.field.camera[key]),
        "Back restores the exact Projects background camera");
    byId("toggle").click();
    await tick();
    await tick();
    const points = app.field.points;
    const inputs = doc.querySelectorAll('#controls input:not([name^="boot-"]), #controls select');
    for (const input of inputs) {
        if (input.name === "grid") continue;
        input.value = input.type === "color" ? "#66bbcc" : input.max || input.options[input.options.length - 1].value;
        input.dispatchEvent(new win.Event("input"));
        if (String(app.settings[input.name]) !== input.value) throw Error(input.name);
    }
    check(inputs.length === 54 && app.field.points === points && app.current === projects, "live tuning reuses grid and navigation");
    const grid = doc.querySelector('[name="grid"]');
    grid.value = 10;
    grid.dispatchEvent(new win.Event("input"));
    check(app.field.points !== points && app.field.points.length <= 3200, "spacing rebuild bounded");
    Object.defineProperty(win.navigator, "clipboard", { configurable: true, value: undefined });
    byId("copy").click();
    await tick();
    const values = JSON.parse(byId("preset").value).mobile;
    check(values.dockScale === 0.58 && values.scrollRange === 420 && values.indicatorFade === 900 &&
        Object.keys(values).length === 54, "reading controls exported");
    check(values.accentRendering === "Soft Glow" && values.glowIntensity === 0.75 && values.glowSpread === 3 &&
        values.packetRadius === 5 && !("packetCoreRadius" in values) && values.backgroundZoom === 2,
        "packet geometry and depth tuning exported independently");
    check(values.grid === 10 && values.accent === "#66bbcc" && values.framing === 1.85 && values.budget === 3600 && !byId("preset").hidden, "selectable clipboard fallback");
    byId("reset").click();
    check(app.settings.layout === "Constellation" && app.settings.accentRendering === "Soft Glow" &&
        app.settings.intensity === 1 && app.settings.frequency === 0.12 && app.settings.brightness === 1 &&
        app.settings.glowIntensity === 0.75 && app.settings.glowSpread === 3 && app.settings.ripple === 4 &&
        app.settings.packetRadius === 2.25 && app.settings.backgroundZoom === 1.35,
        "packet and depth defaults restored");
    check(app.settings.dockScale === 0.45 && app.settings.scrollRange === 260 && app.settings.indicatorFade === 360,
        "reading defaults restored");
    check(app.settings.grid === 20 && app.settings.accent === "#2585ff" && app.settings.budget === 3000 && app.settings.easing === "Smooth" && projects.angle === 1.23, "reset without state loss");
    byId("toggle").click();
    projects.hub.click();
    await settled();
    check(Object.keys(rootCamera).every(key => rootCamera[key] === app.field.camera[key]), "Back restores root grid identity");
    check(app.current === root && root.angle === angle && doc.activeElement === first.button && byId("back").hidden,
        "Back restores root focus and orientation");
    if (app.reduced) {
        // Closing the lab queues a final ResizeObserver paint.
        await tick();
        await tick();
        check(!app.frame && app.field.waves.length === 0, "reduced motion parks the scheduler");
    }
}

async function testConstellation(app, root, doc, surface, resize, settled, setControl) {
    const win = doc.defaultView;
    const grid = { ...app.field.camera };
    const measure = (level, width, height) => {
        const bounds = surface.getBoundingClientRect();
        for (const { button, projection } of level.nodes) {
            const box = button.getBoundingClientRect();
            const label = button.querySelector("span");
            const text = label.getBoundingClientRect();
            check(box.width >= 43.99 && Math.abs(box.x - bounds.x + box.width / 2 - projection.x) < 0.1 &&
                Math.abs(box.y - bounds.y + box.height / 2 - projection.y) < 0.1 &&
                text.left >= bounds.x && text.right <= bounds.x + width && text.bottom <= bounds.y + height &&
                Number(win.getComputedStyle(label).opacity) > 0.8 &&
                doc.elementFromPoint(bounds.x + projection.x, bounds.y + projection.y)?.closest("button") === button,
                `${width}×${height} ${button.dataset.id} accessible billboard and label`);
        }
    };
    for (const [w, h] of [[390, 844], [568, 320]]) {
        await resize(w, h);
        measure(root, w, h);
    }
    await resize(390, 844);
    const world = root.nodes.map(n => ({ ...n.world }));
    const initial = root.nodes.map(n => ({ ...n.projection }));
    root.yaw = 0.42;
    root.pitch = 0.32;
    app.update(0);
    app.render();
    check(root.nodes.every((n, i) => n.world.x === world[i].x && n.world.y === world[i].y && n.world.z === world[i].z),
        "yaw and pitch leave XYZ anchors and floating phase alone");
    check(root.nodes.every((n, i) => n.x !== initial[i].x && n.y !== initial[i].y && n.projection.scale !== initial[i].scale),
        "yaw and pitch change projected centers and perspective independently");
    check([...root.nodes].sort((a, b) => a.projection.depth - b.projection.depth)
        .every((n, i, list) => !i || Number(n.button.style.zIndex) < Number(list[i - 1].button.style.zIndex)),
    "front billboards stack ahead of distant ones");
    const first = root.nodes[0];
    const midpoint = {};
    app.camera.packet(midpoint, first.world, 0.5, null);
    const cross = (midpoint.x - root.cx) * (first.y - root.cy) - (midpoint.y - root.cy) * (first.x - root.cx);
    check(Math.abs(cross) < 0.001 && Math.abs(midpoint.x - (root.cx + first.x) / 2) > 0.1,
        "packets project from world distance onto their exact screen connection");
    if (!app.reduced) {
        root.yawVelocity = 1;
        root.pitchVelocity = 0.7;
        app.update(0.1);
        check(root.yaw > 0.42 && root.pitch > 0.32 && root.yawVelocity < 1 && root.pitchVelocity < 0.7,
            "rotational momentum advances both axes and decays");
    }
    const yaw = root.yaw, pitch = root.pitch, time = root.time;
    first.button.click();
    if (!app.reduced) {
        app.transition.progress = 0.7;
        app.render();
        const distance = app.camera.distance;
        const child = app.current;
        const center = first.button.style.transform;
        check(child.hub === first.button && distance < app.camera.framingDistance && !child.element.style.opacity,
            "approach travels in world space with the original promoted button");
        app.back();
        app.render();
        check(center === first.button.style.transform, "reversing travel preserves the current pose");
        await settled();
        check(app.current === root && root.yaw === yaw && root.pitch === pitch && root.time === time,
            "interrupted travel restores the frozen parent orientation and phase");
        first.button.click();
    }
    await settled();
    const projects = app.current;
    measure(projects, 390, 844);
    await resize(320, 568);
    measure(projects, 320, 568);
    await resize(568, 320);
    measure(projects, 568, 320);
    await resize(390, 844);
    const projectsGrid = { ...app.field.camera };
    check(projects.hub === first.button && projectsGrid.zoom === 1.35 &&
        win.getComputedStyle(first.artwork).opacity === "0", "Projects keeps the promoted return core and field zoom");
    projects.yaw = 0.31;
    projects.pitch = -0.18;
    setControl("layout", "Orbit");
    app.render();
    setControl("layout", "Constellation");
    app.render();
    check(app.current === projects && projects.yaw === 0.31 && projects.pitch === -0.18 && projects.hub === first.button,
        "switching layouts keeps branch and independent 3D orientation");
    projects.nodes[0].button.click();
    await settled();
    check(app.current.item.id === "space-odyssey" && !doc.querySelector("#back").hidden &&
        Math.abs(app.field.camera.zoom - 1.8225) < 0.0001, "Space Odyssey is a leaf with persistent depth");
    doc.querySelector("#back").click();
    await settled();
    check(app.current === projects && projects.yaw === 0.31 && projects.pitch === -0.18 &&
        Object.keys(projectsGrid).every(key => projectsGrid[key] === app.field.camera[key]),
        "Space Odyssey Back restores Projects camera and field phase");
    projects.nodes[5].button.click();
    await settled();
    const article = app.current.article;
    for (let i = 0; i < 120 && !article.querySelector(".project-example"); i++) await tick();
    const sketch = article.querySelector(".project-example canvas");
    check(sketch && win.getComputedStyle(sketch).position === "static" && !app.showcase &&
        article.scrollWidth <= article.clientWidth + 1, "Parallax fits the story after leaving a creature page");
    doc.querySelector("#back").click();
    await settled();
    check(app.current === projects, "An illustrated project returns to the same network");
    setControl("accentRendering", "Soft Glow");
    app.render();
    const dot = first.button.querySelector(".core-return g");
    const glow = doc.createElement("canvas").getContext("2d");
    app.accentParticles.draw(glow, 12.5, 12.5);
    const near = glow.getImageData(15, 12, 1, 1).data[3];
    const far = glow.getImageData(17, 12, 1, 1).data[3];
    const svgFilter = win.getComputedStyle(dot).filter;
    check(svgFilter.includes("drop-shadow") && near > far && near > 0,
        `Canvas sprite and SVG return dots share a Gaussian shadow (${svgFilter}, ${near}/${far})`);
    setControl("accentRendering", "Solid");
    check(win.getComputedStyle(dot).filter === "none" && !app.accentParticles.soft, "Solid restores clean accent dots");
    const ink = doc.createElement("canvas").getContext("2d");
    app.accentParticles.draw(ink, 12.5, 12.5);
    const color = ink.getImageData(12, 12, 1, 1).data;
    check(color[0] === 37 && color[1] === 133 && color[2] === 255 && color[3] === 255,
        "Solid packet center is opaque accent blue");
    doc.querySelector("#reset-camera").click();
    check(!projects.yaw && !projects.pitch, "Lab resets current camera orientation");
    first.button.click();
    await settled();
    check(app.current === root && root.yaw === yaw && root.pitch === pitch &&
        Object.keys(grid).every(key => grid[key] === app.field.camera[key]), "reverse travel restores root camera and grid");
}

try {
    await checkStartup();
    await test();
    result.textContent = `PASS (${checks.length})\n${checks.join("\n")}`;
} catch (error) {
    result.textContent = `FAIL: ${error.stack}\n${checks.join("\n")}`;
}
