import { VirtualCamera } from "../js/engine/VirtualCamera.js";
import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";
import { WindowManager } from "../js/windows/WindowManager.js";
import { ParticleWindow } from "../js/windows/ParticleWindow.js";
import { createWindowElement } from "../js/windows/createWindowElement.js";

export function runCameraChecks(check) {
    const close = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
    const camera = new VirtualCamera({ width: 1200, height: 800 });
    check(camera.isIdentity && camera.worldToScreen(15, 35).x === 15, "camera identity preserves coordinates");
    camera.animateTo({ x: 450, y: 320, zoom: 3 }, { duration: 0 });
    const screen = camera.worldToScreen(125, 250);
    const world = camera.screenToWorld(screen.x, screen.y);
    check(close(world.x, 125) && close(world.y, 250), "camera forward and inverse transforms round-trip");
    const beforeFocal = camera.worldToScreen(125, 250);
    camera.setFocalPoint(0.25, 0.3);
    const afterFocal = camera.worldToScreen(125, 250);
    check(close(beforeFocal.x, afterFocal.x) && close(beforeFocal.y, afterFocal.y), "changing focal configuration preserves current view");
    const focalWorld = camera.screenToWorld(300, 240);
    camera.zoomAt(300, 240, 8, { duration: 1 }); camera.update(0.5);
    const anchor = camera.worldToScreen(focalWorld.x, focalWorld.y);
    check(close(anchor.x, 300) && close(anchor.y, 240), "zoom holds selected world focal point stable");
    const zoom = camera.zoom, x = camera.x;
    camera.reset({ duration: 1 });
    check(camera.zoom === zoom && camera.x === x, "camera reversal starts from current interpolated state");
    camera.update(1);
    check(camera.isIdentity, "reset reaches exact identity without accumulated drift");
    camera.animateTo({ zoom: 1000000 }, { duration: 2, easing: "linear" }); camera.update(1);
    check(close(camera.zoom, 1000), "large zoom uses logarithmic interpolation");
    camera.reset({ duration: 0 });
    camera.animateTo({ zoom: 4, x: 400 }, { duration: 1, easing: "linear" });
    for (let i = 0; i < 30; i++) camera.update(1 / 60);
    const half = camera.zoom;
    camera.reset({ duration: 0 }); camera.animateTo({ zoom: 4, x: 400 }, { duration: 1, easing: "linear" }); camera.update(0.5);
    check(close(camera.zoom, half), "camera interpolation is frame-rate independent");
    camera.frame({ x: 100, y: 100, width: 400, height: 160 }, { duration: 0, padding: 20 });
    const tl = camera.worldToScreen(100, 100), br = camera.worldToScreen(500, 260);
    check(tl.x >= 20 && tl.y >= 20 && br.x <= 1180 && br.y <= 780, "framing contains aspect ratio without stretching");
    check(!camera.frame({ x: 0, y: 0, width: 0, height: 1 }), "invalid or empty framing is safely rejected");
    let invalid = 0;
    for (const zoom of [0, -1, NaN, Infinity]) try { camera.animateTo({ zoom }); } catch { invalid++; }
    check(invalid === 4, "invalid camera zoom cannot enter the transform");
    camera.animateTo({ zoom: 1e20 }, { duration: 0 });
    check(camera.zoom === camera.settings.maxZoom, "zoom limits bound extreme commands");
    camera.reducedMotion = () => true; camera.reset({ duration: 10 });
    check(camera.isIdentity && !camera.transition, "reduced motion skips camera transition");
    camera.reducedMotion = () => false;
    camera.animateTo({ zoom: 2 }, { duration: 5 });
    camera.setViewport(600, 900);
    check(!camera.transition && Number.isFinite(camera.offsetX), "viewport resize cancels stale transitions safely");

    const fixture = document.createElement("div");
    fixture.innerHTML = '<canvas style="position:fixed;left:0;top:0;width:1200px;height:800px;pointer-events:none"></canvas><button>Test</button><p></p><div></div>';
    document.body.append(fixture);
    const canvas = fixture.querySelector("canvas");
    const engine = new DotMatrixEngine(canvas);
    engine.resize();
    const view = new VirtualCamera({ width: engine.width, height: engine.height });
    const pixels = () => canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    try {
        engine.render(); const reference = pixels();
        engine.camera = view; engine.render();
        check(pixels().every((v, i) => v === reference[i]), "identity camera rendering is pixel identical to existing rendering");
        const panel = createWindowElement(fixture.lastElementChild, { id: "camera-test-window", title: "Test" });
        // The isolated harness does not load the portfolio stylesheet.
        panel.style.position = "fixed";
        panel.style.boxSizing = "border-box";
        const manager = new WindowManager(engine, {
            status: fixture.querySelector("p"),
            getWorkspace: () => ({ x: 0, y: 0, width: 1200, height: 800 }),
            getWindowArea: (_, workspace) => workspace
        });
        const entry = manager.register(new ParticleWindow(engine, panel), { launcher: fixture.querySelector("button"), label: "Test" });
        manager.open(entry);
        for (let i = 0; i < 180; i++) { engine.update(1 / 60); manager.update(1 / 60); }
        const state = engine.particles.map(p => [p.homeX, p.homeY, p.x, p.y, p.targetX, p.targetY, p.velocityX, p.velocityY, engine.particleOwners.get(p)]);
        const geometry = JSON.stringify(entry.preview.geometry);
        view.animateTo({ x: 500, y: 350, zoom: 1.5 }, { duration: 0 });
        manager.update(0); engine.render(manager.shapeLayers);
        const rect = panel.getBoundingClientRect();
        const g = entry.preview.geometry;
        const expected = view.worldToScreen(g.x, g.y);
        check(close(rect.left, expected.x) && close(rect.top, expected.y) && close(rect.width, g.columns * g.spacing * view.zoom), "HTML panel shares camera matrix without scaling border Canvas twice");
        const matrix = entry.layer.context.getTransform();
        check(close(matrix.a, engine.pixelRatio * view.zoom) && close(matrix.e, engine.pixelRatio * view.offsetX), "window particle layer applies camera and DPR once");
        check(JSON.stringify(entry.preview.geometry) === geometry && engine.particles.every((p, i) =>
            [p.homeX, p.homeY, p.x, p.y, p.targetX, p.targetY, p.velocityX, p.velocityY, engine.particleOwners.get(p)].every((v, j) => v === state[i][j])), "camera rendering leaves window geometry physics and ownership unchanged");
        manager.hide(entry, false);
        for (let i = 0; i < 180; i++) engine.update(1 / 60);
        const dot = engine.particles[Math.floor(engine.particles.length / 2)];
        engine.visuals.animate(dot, { color: "#fff", opacity: 1 }, { duration: 0 });
        check(view.coverParticle(dot.x, dot.y, dot.radius, { duration: 0 }), "extreme zoom fits within configured limits");
        engine.render(manager.shapeLayers);
        const data = pixels();
        const corner = (x, y) => { const i = (y * canvas.width + x) * 4; return data[i] === 255 && data[i + 3] === 255; };
        check(corner(0, 0) && corner(canvas.width - 1, 0) && corner(0, canvas.height - 1) && corner(canvas.width - 1, canvas.height - 1), "selected white particle covers every viewport corner at extreme zoom");
        const extremeMatrix = engine.ctx.getTransform();
        check(close(extremeMatrix.a, view.zoom * engine.pixelRatio), "extreme zoom rasterizes directly at DPR-scaled camera resolution");
        view.reset({ duration: 0 }); engine.visuals.reset(undefined, { duration: 0 }); engine.render();
        check(pixels().every((v, i) => v === reference[i]), "zoom reset clears full backing store without residual extreme-zoom pixels");
    } finally { fixture.remove(); }
}
