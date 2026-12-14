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
    const { network: app } = await load(new URL("../js/mobile/main.js", import.meta.url).href);
    const root = app.current;
    const surface = doc.querySelector("#surface");
    const byId = id => doc.getElementById(id);
    const settled = async () => {
        for (let i = 0; i < 180 && app.transition; i++) await tick();
        check(!app.transition, "camera settled");
    };
    const resize = async (w, h) => {
        frame.style.width = w + "px";
        frame.style.height = h + "px";
        await tick();
        await tick();
        await tick();
    };
    check(!win.performance.getEntriesByType("resource").some(r => /vendor|glb|WindowManager|CreatureShowcase/i.test(r.name)),
        "mobile loads no desktop manager, showcase or 3D runtime");
    check(root.nodes.every(n => n.button instanceof win.HTMLButtonElement), "semantic nodes");
    for (const [w, h] of [[320,568], [360,800], [390,844], [430,932], [568,320], [844,390]]) {
        await resize(w, h);
        const rect = surface.getBoundingClientRect();
        check(doc.documentElement.scrollWidth === w && rect.width === app.width, `${w}×${h} fitted`);
        const canvas = surface.querySelector("canvas");
        check(canvas.width * canvas.height < 1803000 && app.field.points.length <= 3200, "bounded canvas and field");
        for (let i = 0; i < 24; i++) {
            root.angle = i * Math.PI / 12;
            root.time = i * 0.42;
            app.update(0);
            app.render();
            const boxes = [];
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
        const a = first.button.getBoundingClientRect();
        const matrix = new DOMMatrix(child.element.style.transform);
        const origin = surface.getBoundingClientRect();
        check(parent.element.style.transform && Math.abs(origin.x + matrix.a * child.cx + matrix.e - a.x - a.width / 2) < 0.1 &&
            Math.abs(origin.y + matrix.d * child.cy + matrix.f - a.y - a.height / 2) < 0.1,
            "child origin meets selected node during approach");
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
        byId("back").click();
        await settled();
        check(app.current === root && root.angle === angle, "interrupted approach restored original world");
        first.button.click();
    }
    await settled();
    const projects = app.current;
    check(projects.item.id === "projects" && projects.nodes.length === 3, "Projects child network");
    projects.angle = 1.23;
    projects.nodes[0].button.click();
    await resize(844, 390);
    await settled();
    check(app.current.item.id === "space-odyssey" && doc.querySelector(".leaf"), "resized individual project");
    byId("back").click();
    await settled();
    check(app.current === projects && app.current.angle === 1.23, "child orientation restored");
    byId("toggle").click();
    await tick();
    await tick();
    const points = app.field.points;
    const inputs = doc.querySelectorAll("#controls input, #controls select");
    for (const input of inputs) {
        if (input.name === "grid") continue;
        input.value = input.max || "Linear";
        input.dispatchEvent(new win.Event("input"));
        if (String(app.settings[input.name]) !== input.value) throw Error(input.name);
    }
    check(inputs.length === 25 && app.field.points === points && app.current === projects, "live tuning reuses grid and navigation");
    const grid = doc.querySelector('[name="grid"]');
    grid.value = 10;
    grid.dispatchEvent(new win.Event("input"));
    check(app.field.points !== points && app.field.points.length <= 3200, "spacing rebuild bounded");
    Object.defineProperty(win.navigator, "clipboard", { configurable: true, value: undefined });
    byId("copy").click();
    await tick();
    check(JSON.parse(byId("preset").value).mobile.grid === 10 && !byId("preset").hidden, "selectable clipboard fallback");
    byId("reset").click();
    check(app.settings.grid === 16 && app.settings.easing === "Smooth" && projects.angle === 1.23, "reset without state loss");
    byId("toggle").click();
    byId("back").click();
    await settled();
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
