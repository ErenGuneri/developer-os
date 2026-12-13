import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";
import { VirtualCamera } from "../js/engine/VirtualCamera.js";
import { WindowManager } from "../js/windows/WindowManager.js";
import { ParticleWindow } from "../js/windows/ParticleWindow.js";
import { createWindowElement } from "../js/windows/createWindowElement.js";
import { FullscreenController, createFullscreenEasing } from "../js/windows/FullscreenController.js";
import { createConnectionRoute } from "../js/desktop/ConnectionLines.js";
import { sampleConnection } from "../js/desktop/ConnectionParticles.js";
import { runFullscreenMotionChecks } from "./fullscreen-motion.js";

export function runFullscreenChecks(check) {
    const motion = createFullscreenEasing();
    const velocity = t => (motion(t + 1e-6) - motion(t - 1e-6)) / 2e-6;
    check(motion(0) === 0 && motion(1) === 1 && Math.abs(velocity(0)) < 1e-4 && Math.abs(velocity(1)) < 1e-4,
        "fullscreen easing starts and stops gently at exact endpoints");
    check([0.2, 0.4, 0.6, 0.8].every(t => Math.abs(velocity(t) - velocity(0.5)) < 1e-7),
        "fullscreen easing has constant progress velocity through middle 70 percent");
    check([0.15, 0.85].every(t => Math.abs(velocity(t - 1e-5) - velocity(t + 1e-5)) < 1e-5),
        "fullscreen easing has no velocity discontinuity at ramp joins");
    check(Array.from({ length: 1001 }, (_, i) => motion(i / 1000)).every((v, i) => v >= 0 && v <= 1 && (!i || v >= motion((i - 1) / 1000))),
        "fullscreen easing is monotonic with no overshoot or bounce");
    const asymmetric = createFullscreenEasing(0.1, 0.2);
    check(Math.abs((asymmetric(0.6) - asymmetric(0.4)) - (asymmetric(0.4) - asymmetric(0.2))) < 1e-8,
        "fullscreen ramp proportions remain independently tunable");
    const fixture = document.createElement("div");
    fixture.innerHTML = '<canvas style="position:fixed;inset:0;width:1200px;height:800px"></canvas><nav><button>A</button><button>B</button></nav><h1 style="opacity:0.7">Brand</h1><canvas></canvas><p></p><div></div>';
    document.body.append(fixture);
    const engine = new DotMatrixEngine(fixture.querySelector("canvas")); engine.resize();
    const camera = new VirtualCamera({ width: engine.width, height: engine.height }); engine.camera = camera;
    const launcher = fixture.querySelector("nav"), branding = fixture.querySelector("h1");
    const connections = { canvas: fixture.querySelectorAll("canvas")[1] };
    const outlines = {};
    let pointerEnabled = true;
    const manager = new WindowManager(engine, { status: fixture.querySelector("p"), preserveOnResize: true,
        getWorkspace: () => ({ x: 280, y: 0, width: engine.width - 280, height: engine.height }),
        getWindowArea: (_, workspace) => workspace });
    const entries = [...launcher.querySelectorAll("button")].map((button, index) => {
        const panel = createWindowElement(fixture.lastElementChild, { id: `fullscreen-${index}`, title: button.textContent });
        panel.style.position = "fixed"; panel.style.boxSizing = "border-box";
        return manager.register(new ParticleWindow(engine, panel), { launcher: button, label: button.textContent,
            size: index ? { width: 250, height: 420 } : { width: 620, height: 260 } });
    });
    const step = (count = 60) => { for (let i = 0; i < count; i++) { camera.update(1 / 60); engine.update(1 / 60); manager.update(1 / 60); } };
    const [a, b] = entries;
    let fullscreen;
    try {
        manager.open(a); manager.open(b); step(180);
        const route = createConnectionRoute(20, 40, a.preview.geometry.x,
            a.preview.geometry.y + a.preview.geometry.rows * a.preview.geometry.spacing / 2, "diagonal");
        engine.formShape("connection-test", sampleConnection(route, 20));
        connections.entries = [{ id: "connection-test", windowEntry: a, route, sx: 20, sy: 40, progress: 1 }];
        connections.settings = { style: "diagonal", horizontalLead: 16 };
        manager.shapeLayers.set("connection-test", { context: null, color: "#e8e8e8" });
        fullscreen = new FullscreenController({ engine, camera, manager, launcher, branding, connections, outlines,
            setPointerEnabled: value => { pointerEnabled = value; } });
        runFullscreenMotionChecks({ check, fullscreen, manager, camera, engine, entry: a });
        const geometry = JSON.stringify(a.preview.geometry);
        const otherGeometry = JSON.stringify(b.preview.geometry);
        const members = engine.getShapeParticles(a.preview.panel.id);
        const targetSnapshot = members.map(p => [p.targetX, p.targetY]);
        const homeSnapshot = members.map(p => [p.homeX, p.homeY]);
        const originalMembersB = engine.getShapeParticles(b.preview.panel.id);
        const input = document.createElement("input"); input.value = "Keep application state"; a.preview.panel.append(input); input.focus();
        const scroll = document.createElement("div");
        scroll.style.cssText = "height:80px;overflow:auto";
        scroll.innerHTML = '<div style="height:1000px">Scrollable application content</div>';
        a.preview.panel.append(scroll); scroll.scrollTop = 150;
        const launcherBefore = launcher.getBoundingClientRect();
        const brandingBefore = branding.getBoundingClientRect();
        manager.toggleMaximized(a); step(15);
        const simulatedState = members.map(p => [p.x, p.y, p.targetX, p.targetY, p.velocityX, p.velocityY, p.state]);
        fullscreen.update(0);
        check(members.every((p, i) => [p.x, p.y, p.targetX, p.targetY, p.velocityX, p.velocityY, p.state].every((v, j) => v === simulatedState[i][j])),
            "fullscreen render geometry never writes particle simulation state");
        const launcherExpected = camera.worldToScreen(launcherBefore.left, launcherBefore.top);
        const brandExpected = camera.worldToScreen(brandingBefore.left, brandingBefore.top);
        const launcherDuring = launcher.getBoundingClientRect(), brandDuring = branding.getBoundingClientRect();
        check(Math.abs(launcherDuring.left - launcherExpected.x) < 0.01 && Math.abs(launcherDuring.width - launcherBefore.width * camera.zoom) < 0.01 &&
            Math.abs(brandDuring.left - brandExpected.x) < 0.01 && Math.abs(brandDuring.top - brandExpected.y) < 0.01,
            "launcher and branding share world camera translation and uniform scale");
        check(launcher.style.opacity === "1", "desktop camera movement is visible before secondary fade");
        const aligned = () => fullscreen.slots.every(({ position, u, v }) => {
            const point = camera.worldToScreen(position.x, position.y);
            const r = fullscreen.frameRect;
            const inset = fullscreen.settings.borderInset * fullscreen.progress;
            return Math.abs(point.x - (r.x + inset + (r.width - 2 * inset) * u)) < 1e-6 &&
                Math.abs(point.y - (r.y + inset + (r.height - 2 * inset) * v)) < 1e-6;
        });
        check(aligned(), "intermediate border render positions exactly align with HTML presentation");
        const context = a.layer.context;
        const originalArc = context.arc;
        const drawn = [];
        context.arc = function(x, y, ...args) { drawn.push([x, y]); return originalArc.call(this, x, y, ...args); };
        engine.render(manager.shapeLayers);
        context.arc = originalArc;
        const renderCoordinates = new Set([...a.layer.renderPositions.values()].map(p => `${p.x},${p.y}`));
        check(drawn.length === members.length && drawn.every(([x, y]) => renderCoordinates.has(`${x},${y}`)),
            "Canvas draws authoritative presentation geometry instead of spring positions");
        const connectionEnd = connections.renderRoutes.get("connection-test").points.at(-1);
        const connectionScreen = camera.worldToScreen(connectionEnd.x, connectionEnd.y);
        const firstRender = camera.worldToScreen(fullscreen.slots[0].position.x, fullscreen.slots[0].position.y);
        check(Math.abs(connectionScreen.x - firstRender.x) < 1e-6 && Math.abs(connectionScreen.y - fullscreen.frameRect.y - fullscreen.frameRect.height / 2) < 1e-6,
            "connection anchor remains attached to adaptive fullscreen perimeter");
        check(engine.getShapeParticles("connection-test").every(p => manager.shapeLayers.get("connection-test").renderPositions.has(p)),
            "Hybrid connection particles share render-only routing without reassignment");
        const intermediate = a.preview.panel.style.transform;
        const progress = fullscreen.progress;
        manager.toggleMaximized(a);
        check(fullscreen.progress === progress && a.preview.panel.style.transform === intermediate, "fullscreen reversal preserves current presentation without reset");
        step(10);
        check(aligned(), "reversed transition border has no spring lag or oscillation");
        manager.toggleMaximized(a); step(60);
        const rect = a.preview.panel.getBoundingClientRect();
        check(fullscreen.progress === 1 && rect.left === 0 && rect.top === 0 && rect.width === 1200 && rect.height === 800,
            "fullscreen occupies complete viewport without nonuniform scaling");
        check(a.preview.panel.style.transform.startsWith("matrix(1,") && input.value === "Keep application state",
            "fullscreen final HTML has normal scale and preserves application DOM state");
        check(JSON.stringify(a.preview.geometry) === geometry && JSON.stringify(b.preview.geometry) === otherGeometry,
            "fullscreen presentation leaves all logical window geometry unchanged");
        check(engine.getShapeParticles(a.preview.panel.id).every((p, i) => p === members[i] && p.homeX === homeSnapshot[i][0] && p.homeY === homeSnapshot[i][1]),
            "fullscreen border preserves particle membership and home positions");
        check(engine.getShapeParticles(b.preview.panel.id).every((p, i) => p === originalMembersB[i]), "other windows retain exclusive particle groups");
        check(launcher.inert && b.preview.panel.inert && !a.preview.panel.inert && !pointerEnabled, "fullscreen isolates keyboard and pointer input to selected application");
        manager.toggleMaximized(b);
        check(fullscreen.entry === a, "only one application may be fullscreen");
        const slot = fullscreen.slots[0];
        const position = camera.worldToScreen(slot.position.x, slot.position.y);
        check(Math.abs(position.x - 2) < 1e-6 && Math.abs(position.y - 2) < 1e-6, "particle render positions align with fullscreen screen perimeter");
        check(members.every((p, i) => p.targetX === targetSnapshot[i][0] && p.targetY === targetSnapshot[i][1]),
            "fullscreen keeps original spring targets untouched");
        launcher.ownerDocument.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); step(60);
        check(!fullscreen.entry && camera.isIdentity && !camera.transition, "Escape restores exact identity camera");
        check(members.every((p, i) => Math.abs(p.targetX - targetSnapshot[i][0]) < 1e-6 && Math.abs(p.targetY - targetSnapshot[i][1]) < 1e-6),
            "restore returns original border targets without releasing particles");
        check(!launcher.inert && !b.preview.panel.inert && pointerEnabled && branding.style.opacity === "0.7", "restore returns original desktop appearance and interaction");
        check(input === a.preview.panel.querySelector("input") && launcher.ownerDocument.activeElement === input, "restore preserves application DOM and focus");
        check(scroll.scrollTop === 150, "restore preserves application scroll position");
        check(!a.layer.renderPositions && !b.layer.renderPositions && !launcher.style.transform && !branding.style.transform &&
            !engine.shapes.get(a.preview.panel.id).recruitmentPaused, "restore removes presentation overrides and returns normal simulation rendering");
        check(!manager.shapeLayers.get("connection-test").renderPositions && !connections.renderRoutes,
            "restore clears connection presentation overrides");
        const springParticle = engine.getShapeParticles(a.preview.panel.id)[0];
        const oldX = springParticle.x;
        a.preview.moveTo(a.preview.geometry.x + 24, a.preview.geometry.y + 16);
        check(springParticle.x === oldX && springParticle.targetX !== oldX && !a.layer.renderPositions,
            "ordinary dragging still changes spring targets without moving particles directly");
        step(1);
        check(springParticle.x !== springParticle.targetX, "ordinary dragging retains spring lag after fullscreen restore");
        step(120);
        manager.toggleMaximized(a); step(41);
        const nearEnd = a.preview.panel.getBoundingClientRect(); step(1);
        const end = a.preview.panel.getBoundingClientRect();
        check(Math.abs(nearEnd.width - end.width) < 3 && Math.abs(nearEnd.left - end.left) < 3,
            "camera-to-layout handoff has no discrete end-of-transition jump");
        manager.toggleMaximized(a); step(60);
        for (const mode of ["dynamic", "real-time", "settled"]) {
            a.preview.setRecruitment(mode); manager.toggleMaximized(a); step(60);
            const shape = engine.shapes.get(a.preview.panel.id);
            const recruitment = mode === "settled" ? shape.settledRecruitment
                : mode === "dynamic" ? shape.recruitment : shape.realTimeRecruitment;
            check(shape.recruitmentPaused && recruitment,
                `${mode} recruitment state is retained and paused during fullscreen`);
            manager.toggleMaximized(a); step(60);
            check(a.preview.recruitmentMode === mode, `${mode} preference survives restore`);
        }
        a.preview.setRecruitment("persistent");
        manager.toggleMaximized(a); step(10); manager.hide(a, true);
        check(camera.isIdentity && !fullscreen.entry && a.minimized && !launcher.inert, "minimize during entry safely returns to desktop");
        manager.open(a); step(120); manager.toggleMaximized(a); step(60); manager.hide(a, false);
        check(camera.isIdentity && !fullscreen.entry && !a.preview.isOpen, "closing fullscreen resets camera and presentation state");
        manager.open(a); step(120);
        manager.toggleMaximized(a); step(20);
        fullscreen.beforeResize(); engine.resize(); camera.setViewport(900, 1200); engine.width = 900; engine.height = 1200;
        manager.resize(); fullscreen.afterResize();
        check(fullscreen.entry === a && fullscreen.progress === 1 && a.preview.panel.style.width === "900px" && a.preview.panel.style.height === "1200px",
            "portrait viewport resize safely rebuilds fullscreen presentation");
        fullscreen.restore(); step(60);
        check(camera.isIdentity && !fullscreen.entry, "restore after resize returns to a valid desktop");
        manager.toggleMaximized(b); step(60);
        check(fullscreen.entry === b && b.preview.panel.style.width === "900px", "a different tall application can become fullscreen after restore");
        fullscreen.restore(); step(10);
        fullscreen.beforeResize(); engine.resize(); camera.setViewport(engine.width, engine.height); manager.resize(); fullscreen.afterResize();
        check(!fullscreen.entry && camera.isIdentity, "resize during restore finishes at desktop identity");
        camera.reducedMotion = () => true; manager.toggleMaximized(a);
        check(fullscreen.progress === 1 && !camera.transition, "reduced motion enters fullscreen immediately");
        manager.toggleMaximized(a);
        check(camera.isIdentity && !fullscreen.entry, "reduced motion restores immediately");
        const available = engine.getAvailableParticleCount("budget-pressure");
        const targets = engine.particles.filter(p => !engine.particleOwners.has(p)).slice(0, available).map(p => ({ x: p.homeX, y: p.homeY }));
        if (targets.length) engine.formShape("budget-pressure", targets);
        manager.toggleMaximized(a);
        check(fullscreen.progress === 1, "fullscreen needs no additional particles under pool exhaustion");
        manager.hide(a, false); step(240);
        check(!engine.shapes.has(a.preview.panel.id), "closing fullscreen leaves no owned particle leaks");
    } finally { fullscreen?.destroy(); fixture.remove(); }
}
