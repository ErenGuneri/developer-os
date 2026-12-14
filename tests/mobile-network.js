const frame = document.querySelector("iframe");
const result = document.querySelector("#result");
const checks = [];
function check(condition, message) {
    if (!condition) throw new Error(message);
    checks.push(message);
}
const tick = () => new Promise(requestAnimationFrame);

async function test() {
    await new Promise(resolve => {
        frame.onload = resolve;
        frame.src = "../mobile-playground.html";
    });
    const win = frame.contentWindow, doc = win.document;
    const load = win.Function("url", "return import(url)");
    await load(new URL("../js/mobile/entry.js", import.meta.url).href);
    const { network: app } = await load(new URL("../js/mobile/main.js", import.meta.url).href);
    const root = app.current;
    const rootCamera = { ...app.field.camera };
    const surface = doc.querySelector("#surface");
    const byId = id => doc.getElementById(id);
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
        byId("back").hidden && projects.status.textContent === "Projects03 nodes",
        "Projects shows the interactive arrow core and local status");
    const projectsCamera = { ...app.field.camera };
    check(projectsCamera.zoom === 1.35, "persistent Projects magnification");
    app.field.ripple(130, 160);
    const wave = app.field.waves.at(-1);
    check(Math.abs(wave.x * projectsCamera.zoom + projectsCamera.x - 130) < 0.0001 &&
        Math.abs(wave.y * projectsCamera.zoom + projectsCamera.y - 160) < 0.0001,
        "zoomed ripple maps back to the touched screen point");
    check(projects.item.id === "projects" && projects.nodes.length === 3, "Projects child network");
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
        await scroll(2);
        check(detail.copy.querySelector("a:last-child").getBoundingClientRect().bottom <= article.getBoundingClientRect().bottom,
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
    const inputs = doc.querySelectorAll("#controls input, #controls select");
    for (const input of inputs) {
        if (input.name === "grid") continue;
        input.value = input.type === "color" ? "#66bbcc" : input.max || "Linear";
        input.dispatchEvent(new win.Event("input"));
        if (String(app.settings[input.name]) !== input.value) throw Error(input.name);
    }
    check(inputs.length === 47 && app.field.points === points && app.current === projects, "live tuning reuses grid and navigation");
    const grid = doc.querySelector('[name="grid"]');
    grid.value = 10;
    grid.dispatchEvent(new win.Event("input"));
    check(app.field.points !== points && app.field.points.length <= 3200, "spacing rebuild bounded");
    Object.defineProperty(win.navigator, "clipboard", { configurable: true, value: undefined });
    byId("copy").click();
    await tick();
    const values = JSON.parse(byId("preset").value).mobile;
    check(values.dockScale === 0.58 && values.scrollRange === 420 && values.indicatorFade === 900 &&
        Object.keys(values).length === 47, "reading controls exported");
    check(values.packetGlowIntensity === 1 && values.packetGlowRadius === 8 &&
        values.packetRadius === 5 && values.packetCoreRadius === 3 && values.backgroundZoom === 2,
        "packet geometry and depth tuning exported independently");
    check(values.grid === 10 && values.accent === "#66bbcc" && values.framing === 1.85 && values.budget === 3600 && !byId("preset").hidden, "selectable clipboard fallback");
    byId("reset").click();
    check(app.settings.packetGlowIntensity === 0.12 && app.settings.packetGlowRadius === 3 &&
        app.settings.packetRadius === 1.6 && app.settings.packetCoreRadius === 0.75 && app.settings.backgroundZoom === 1.35,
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

try {
    await test();
    result.textContent = `PASS (${checks.length})\n${checks.join("\n")}`;
} catch (error) {
    result.textContent = `FAIL: ${error.stack}\n${checks.join("\n")}`;
}
