import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";
import { VirtualCamera } from "../js/engine/VirtualCamera.js";
import { WindowManager } from "../js/windows/WindowManager.js";
import { ParticleWindow } from "../js/windows/ParticleWindow.js";
import { createWindowElement } from "../js/windows/createWindowElement.js";
import { FullscreenController } from "../js/windows/FullscreenController.js";

export function runFullscreenChecks(check) {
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
    const fullscreen = new FullscreenController({ engine, camera, manager, launcher, branding, connections, outlines,
        setPointerEnabled: value => { pointerEnabled = value; } });
    const step = (count = 60) => { for (let i = 0; i < count; i++) { camera.update(1 / 60); engine.update(1 / 60); manager.update(1 / 60); } };
    const [a, b] = entries;
    try {
        manager.open(a); manager.open(b); step(180);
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
        manager.toggleMaximized(a); step(15);
        const intermediate = a.preview.panel.style.transform;
        const progress = fullscreen.progress;
        manager.toggleMaximized(a);
        check(fullscreen.progress === progress && a.preview.panel.style.transform === intermediate, "fullscreen reversal preserves current presentation without reset");
        step(10); manager.toggleMaximized(a); step(60);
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
        const position = camera.worldToScreen(slot.particle.targetX, slot.particle.targetY);
        check(Math.abs(position.x - 2) < 1e-6 && Math.abs(position.y - 2) < 1e-6, "particle border targets align with fullscreen screen perimeter");
        launcher.ownerDocument.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); step(60);
        check(!fullscreen.entry && camera.isIdentity && !camera.transition, "Escape restores exact identity camera");
        check(members.every((p, i) => Math.abs(p.targetX - targetSnapshot[i][0]) < 1e-6 && Math.abs(p.targetY - targetSnapshot[i][1]) < 1e-6),
            "restore returns original border targets without releasing particles");
        check(!launcher.inert && !b.preview.panel.inert && pointerEnabled && branding.style.opacity === "0.7", "restore returns original desktop appearance and interaction");
        check(input === a.preview.panel.querySelector("input") && launcher.ownerDocument.activeElement === input, "restore preserves application DOM and focus");
        check(scroll.scrollTop === 150, "restore preserves application scroll position");
        manager.toggleMaximized(a); step(41);
        const nearEnd = a.preview.panel.getBoundingClientRect(); step(1);
        const end = a.preview.panel.getBoundingClientRect();
        check(Math.abs(nearEnd.width - end.width) < 3 && Math.abs(nearEnd.left - end.left) < 3,
            "camera-to-layout handoff has no discrete end-of-transition jump");
        manager.toggleMaximized(a); step(60);
        for (const mode of ["dynamic", "real-time"]) {
            a.preview.setRecruitment(mode); manager.toggleMaximized(a); step(60);
            check(!engine.shapes.get(a.preview.panel.id).realTimeRecruitment && !engine.shapes.get(a.preview.panel.id).recruitment,
                `${mode} preference suspends only during fullscreen`);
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
    } finally { fullscreen.destroy(); fixture.remove(); }
}
