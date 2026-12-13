import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";
import { ParticleWindow } from "../js/windows/ParticleWindow.js";
import { WindowManager } from "../js/windows/WindowManager.js";
import { createWindowElement } from "../js/windows/createWindowElement.js";
import { LauncherOutlines, launcherOutlineSettings } from "../js/desktop/LauncherOutlines.js";
import { VirtualCamera } from "../js/engine/VirtualCamera.js";
import { FullscreenController } from "../js/windows/FullscreenController.js";

export function runDesktopPolishChecks(check) {
    const fixture = document.createElement("div");
    fixture.innerHTML = '<canvas style="width:1920px;height:1080px"></canvas><nav style="position:fixed;left:0;top:0;width:260px;height:180px"><button style="width:240px;height:54px">A</button><button style="width:240px;height:54px">B</button></nav><p></p><div></div><h1>Brand</h1><canvas></canvas>';
    document.body.append(fixture);
    const canvas = fixture.querySelector("canvas");
    const engine = new DotMatrixEngine(canvas); engine.resize();
    const camera = new VirtualCamera({ width: engine.width, height: engine.height }); engine.camera = camera;
    let workspace = { x: 280, y: 0, width: 1640, height: 1080 };
    const launcher = fixture.querySelector("nav");
    const manager = new WindowManager(engine, { getWorkspace: () => workspace, getWindowArea: (_, area) => area,
        status: fixture.querySelector("p"), preserveOnResize: true });
    const outlines = new LauncherOutlines(engine, launcher, manager.shapeLayers);
    const entries = [...launcher.children].map((button, i) => {
        const panel = createWindowElement(fixture.querySelector("div"), { id: `polish-${i}`, title: button.textContent });
        outlines.register(button, `polish-outline-${i}`);
        return manager.register(new ParticleWindow(engine, panel, { workspaceResize: true }),
            { launcher: button, label: button.textContent, size: { width: 640, height: 410 } });
    });
    manager.beforeWindowParticles = (id, count) => outlines.yieldForWindow(id, count);
    const [a, b] = entries;
    const step = () => { for (let i = 0; i < 240; i++) { camera.update(1 / 60); engine.update(1 / 60); manager.update(1 / 60); } outlines.update(1); };
    const snapshot = preview => JSON.stringify(preview.geometry);
    const connections = { canvas: fixture.querySelectorAll("canvas")[1], entries: [], settings: {} };
    const fullscreen = new FullscreenController({ engine, camera, manager, launcher, branding: fixture.querySelector("h1"),
        connections, outlines, setPointerEnabled() {} });
    try {
        manager.open(a); manager.open(b); step();
        check(a.preview.geometry.columns * 10 === 640 && a.preview.geometry.rows * 10 === 410, "desktop preserves app initial size");
        const other = engine.getShapeParticles(b.preview.panel.id);
        const otherTargets = other.map(p => [p.targetX, p.targetY]);
        a.preview.moveTo(296, 16); a.preview.resizeTo(1e5, 1e5);
        check(a.preview.geometry.columns * 10 === 1600 && a.preview.geometry.rows * 10 === 1040, "1080p manual resize reaches workspace edge beyond 720x480");
        check(other.every((p, i) => engine.getShapeParticles(b.preview.panel.id)[i] === p && p.targetX === otherTargets[i][0] && p.targetY === otherTargets[i][1]), "large resize preserves other window particles and targets");
        const large = snapshot(a.preview);
        manager.hide(a, true); step(); manager.open(a); step();
        check(snapshot(a.preview) === large, "large manual geometry survives minimize restore");
        const fullscreenOutline = engine.getShapeParticles(outlines.entries[0].id);
        fullscreen.enter(a); step();
        check(outlines.suspended && connections.suspended && engine.getShapeParticles(outlines.entries[0].id).every((p, i) => p === fullscreenOutline[i]), "fullscreen suspends decorations while retaining outline particles");
        fullscreen.restore(); step();
        check(snapshot(a.preview) === large && camera.isIdentity, "large manual geometry survives camera fullscreen restore");
        manager.hide(a, false); step(); manager.open(a); step();
        check(snapshot(a.preview) === large, "large manual geometry survives close reopen");
        for (const [width, height] of [[2560, 1440], [3840, 2160], [5120, 1440]]) {
            canvas.style.width = `${width}px`; canvas.style.height = `${height}px`; engine.resize(); camera.setViewport(width, height);
            workspace = { x: 280, y: 0, width: width - 280, height }; manager.resize();
            a.preview.moveTo(296, 16); a.preview.resizeTo(1e5, 1e5);
            const g = a.preview.geometry;
            check(g.columns * g.spacing === Math.floor((width - 312) / g.spacing) * g.spacing &&
                g.rows * g.spacing === Math.floor((height - 32) / g.spacing) * g.spacing, `workspace-relative manual bounds at ${width}x${height}`);
        }
        canvas.style.width = "900px"; canvas.style.height = "600px"; engine.resize(); camera.setViewport(900, 600);
        workspace = { x: 280, y: 0, width: 620, height: 600 }; manager.resize(); step();
        check(entries.every(({ preview }) => { const g = preview.geometry; return g.x >= 296 && g.y >= 16 &&
            g.x + g.columns * g.spacing <= 884 && g.y + g.rows * g.spacing <= 584; }), "viewport shrink safely clamps large windows inside reserved workspace");
        a.preview.resizeTo(0, 0);
        check(a.preview.geometry.columns * a.preview.geometry.spacing >= 140 && a.preview.geometry.rows * a.preview.geometry.spacing >= 86, "manual resize preserves minimum geometry");
        const members = engine.getShapeParticles(outlines.entries[0].id);
        const targets = members.map(p => [p.targetX, p.targetY]);
        let outlineForms = 0;
        const formShape = engine.formShape.bind(engine);
        engine.formShape = (id, ...args) => {
            if (id === outlines.entries[0].id) outlineForms++;
            return formShape(id, ...args);
        };
        manager.hide(a, true); a.launcher.blur(); outlines.update(1);
        const outline = outlines.entries[0];
        check(members.length > 0 && engine.getShapeParticles(outline.id).length === members.length && engine.getShapeParticles(outline.id).every((p, i) => p === members[i] && p.targetX === targets[i][0] && p.targetY === targets[i][1]), "minimize retains exact rectangle membership and targets");
        check(outline.brightness === launcherOutlineSettings.inactiveBrightness, "minimized outline settles to subdued brightness");
        outline.hovered = true; outlines.update(1);
        check(outline.brightness === launcherOutlineSettings.hoverBrightness, "minimized outline preserves hover highlight");
        outline.hovered = false; manager.hide(b, true); b.launcher.blur(); outlines.update(1);
        check(outlines.entries.every(e => engine.getShapeParticles(e.id).length > 0 && e.brightness === launcherOutlineSettings.inactiveBrightness), "multiple minimized apps retain subdued rectangles");
        const priorColor = outline.brightness;
        manager.open(a); outlines.update(1 / 60);
        check(outline.brightness > priorColor && outline.brightness < launcherOutlineSettings.activeBrightness, "restore interpolates outline brightness smoothly");
        const retained = engine.getShapeParticles(outline.id);
        manager.open(a); outlines.update(1);
        check(outline.brightness === launcherOutlineSettings.activeBrightness && engine.getShapeParticles(outline.id).length === retained.length && engine.getShapeParticles(outline.id).every((p, i) => p === retained[i]), "restore brightens retained outline without reformation");
        check(outlineForms === 0, "minimize and restore never reform an unchanged retained rectangle");
        manager.hide(a, false); a.launcher.blur(); outlines.update(1);
        check(!engine.shapes.get(outline.id)?.active, "close releases unhovered unfocused outline");
        outline.hovered = true; outlines.update(1);
        check(engine.shapes.get(outline.id)?.active, "closed app still allows hover rectangle");
        const suspended = engine.getShapeParticles(outline.id);
        outlines.suspended = true; outline.hovered = false; outlines.update(1);
        check(engine.getShapeParticles(outline.id).every((p, i) => p === suspended[i]), "boot-style suspension leaves existing outlines unchanged");
        outlines.suspended = false;
        outline.hovered = false; outlines.update(1); step(); manager.open(a); step();
        const all = engine.particles.length;
        const reserve = engine.getAvailableParticleCount("blocker");
        check(engine.formShape("blocker", engine.particles.filter(p => !engine.particleOwners.has(p)).slice(0, reserve).map(p => ({ x: p.homeX, y: p.homeY }))), "scarcity fixture occupies free particles");
        const blocker = engine.getShapeParticles("blocker");
        const before = engine.getAvailableParticleCount(a.preview.panel.id);
        a.preview.resizeTo(1e5, 1e5);
        const after = engine.getShapeParticles(a.preview.panel.id).length;
        check(after > before && outlines.entries.some(e => !engine.shapes.has(e.id)), "functional resize reclaims decorative outline particles on shortage");
        check(engine.particles.length === all && blocker.every(p => engine.particleOwners.get(p)?.id === "blocker"), "particle-limited resize never creates or steals particles");
        check(after < 2 * (58 + 56), "particle-limited resize safely stops below workspace capacity");
        outlines.update(1);
        check(outlines.entries.every(e => !engine.shapes.get(e.id)?.active), "scarce pool gracefully skips minimized and open decorations");
        const owned = [...engine.shapes.values()].flatMap(s => s.active ? s.members : []);
        check(new Set(owned).size === owned.length, "large and scarce resizing preserve exclusive particle ownership");
        const legacy = new ParticleWindow(engine, a.preview.panel);
        check(!legacy.workspaceResize, "engine playground retains fixed resize policy by default");
    } finally {
        fullscreen.destroy(); outlines.observer.disconnect(); fixture.remove();
    }
}
