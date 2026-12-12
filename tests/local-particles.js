import { LocalParticleCanvas } from "../js/local/LocalParticleCanvas.js";
import { proceduralShape, sampleSilhouette, sampleLocalImage, loadLocalShape } from "../js/local/ShapeSources.js";
import { localParticleScheduler } from "../js/local/LocalParticleScheduler.js";
import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";
import { runMorphChecks } from "./morph-choreography.js";

const checks = [];
function check(value, name) { if (!value) throw Error(name); checks.push(name); }
const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
async function waitFor(predicate) { const end = performance.now() + 8000; while (!predicate()) { if (performance.now() > end) throw Error("Local fixture timed out"); await tick(); } }
function fixture(count = 128) {
    const canvas = document.createElement("canvas"); canvas.style.cssText = "width:320px;height:240px;object-fit:contain"; document.body.append(canvas);
    const view = new LocalParticleCanvas(canvas, { external: true, count });
    view.resizeObserver.disconnect(); view.intersectionObserver.disconnect(); view.intersecting = true;
    return view;
}
const advance = (view, seconds = 3) => { for (let i = 0; i < seconds * 120; i++) { view.update(1 / 120); view.render(); } };
const snapshot = engine => JSON.stringify(engine.particles.map(p => [p.x, p.y, p.homeX, p.homeY, p.targetX, p.targetY, p.velocityX, p.velocityY]));

export async function runLocalChecks() {
    const a = fixture(), b = fixture(64), desktopCanvas = document.createElement("canvas");
    desktopCanvas.style.cssText = "width:400px;height:300px"; document.body.append(desktopCanvas);
    const desktop = new DotMatrixEngine(desktopCanvas); desktop.resize(); desktop.formShape("desktop-window", [{ x: 40, y: 40 }]);
    const desktopState = snapshot(desktop), owners = desktop.particleOwners.size;
    try {
        a.form(proceduralShape("circle", 256)); b.form(sampleSilhouette("tree"));
        check(a.particles !== b.particles && !a.particles.some(p => b.particles.includes(p) || desktop.particles.includes(p)), "local canvases own distinct pools independent of desktop particles");
        const particles = [...a.particles]; advance(a, 0.25);
        const state = a.particles.map(p => [p.x, p.y, p.velocityX, p.velocityY]);
        a.morph(sampleSilhouette("rocket"));
        check(a.particles.every((p, i) => p === particles[i] && state[i].every((v, j) => v === [p.x, p.y, p.velocityX, p.velocityY][j])), "morph preserves particle identity positions and velocities");
        advance(a, 0.05); a.morph(proceduralShape("diamond")); advance(a, 0.05); a.morph(sampleSilhouette("fish")); advance(a);
        check(!a.moving.size && !a.visuals.active.size && !a.needsFrame && !a.render(), "interrupted morphs settle and stop redundant update/render work");
        a.form({ aspect: 2, points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] });
        const visible = a.particles.filter(p => p.active);
        check(visible.length === 2 && Math.abs(Math.abs(visible[1].targetX - visible[0].targetX) / Math.abs(visible[1].targetY - visible[0].targetY) - 2) < 1e-8, "normalized shape targets preserve source aspect ratio");
        advance(a); check(a.particles.filter(p => (p.visual?.opacity ?? p.opacity) > 0.01).length === 2, "excess particles fade dormant when target counts shrink");
        const position = a.particles.map(p => [p.x, p.y, p.velocityX, p.velocityY]);
        const scale = Math.min(240 / a.width, 400 / a.height), offsetX = (240 - a.width * scale) / 2, offsetY = (400 - a.height * scale) / 2;
        a.resize(240, 400);
        check(a.particles.every((p, i) => p === particles[i] && Math.abs(p.x - position[i][0] * scale - offsetX) < 1e-8 &&
            Math.abs(p.y - position[i][1] * scale - offsetY) < 1e-8 && p.velocityX === position[i][2] * scale && p.velocityY === position[i][3] * scale),
        "resize retains identity and uniformly remaps current positions/velocities without a visible bitmap handoff jump");
        check(a.canvas.width === Math.round(240 * devicePixelRatio) && a.canvas.height === Math.round(400 * devicePixelRatio), "local backing store follows DPR and logical content size");
        a.form(proceduralShape("circle"));
        const visualUpdate = a.visuals.update; let flushes = 0;
        a.visuals.update = function(dt) { if (dt === 0) flushes++; return visualUpdate.call(this, dt); };
        a.configure({ count: 256, density: 1 }); a.visuals.update = visualUpdate;
        check(flushes <= 2, "growing a pool during active morphing batches timeline flushes instead of rescanning per newborn particle");
        check(a.particles.length === 256 && a.particles.slice(0, 128).every((p, i) => p === particles[i]) && a.visuals.members.size === 256, "capacity grows without replacing existing particles or visual membership");
        a.configure({ count: 64 }); advance(a);
        check(a.particles.length === 256 && a.particles.filter(p => p.active).length === 64, "smaller budgets retain dormant capacity for future reuse");
        a.canvas.style.cssText = "width:240px;height:400px;object-fit:contain;transform:scale(1.5);transform-origin:0 0";
        const rect = a.canvas.getBoundingClientRect(), local = a.screenToLocal(rect.left + rect.width / 4, rect.top + rect.height / 4);
        check(Math.abs(local.x - 60) < 1e-8 && Math.abs(local.y - 100) < 1e-8, "local pointer mapping reverses HTML camera scaling");
        a.configure({ interactive: true }); const p = a.particles.find(p => p.active);
        const sx = rect.left + (p.anchorX + 2) / a.width * rect.width, sy = rect.top + p.anchorY / a.height * rect.height;
        a.canvas.dispatchEvent(new PointerEvent("pointermove", { clientX: sx, clientY: sy })); a.update(1 / 120);
        check(p.targetX !== p.anchorX, "optional pointer interaction subtly offsets local targets");
        a.canvas.dispatchEvent(new PointerEvent("pointerleave")); a.update(1 / 120);
        check(p.targetX === p.anchorX && p.targetY === p.anchorY, "pointer leave restores shape targets without permanent distortion");
        a.disperse(); const beforePause = snapshot(a); a.setVisible(false); advance(a, 0.2);
        check(snapshot(a) === beforePause && !a.needsFrame, "hidden local views pause simulation and rendering");
        a.setVisible(true); advance(a, 0.2); check(snapshot(a) !== beforePause, "visible local views resume their existing motion");
        const dispersedX = p.anchorX, dispersedY = p.anchorY, dispersedScale = Math.min(480 / a.width, 320 / a.height);
        const dispersedOffsetX = (480 - a.width * dispersedScale) / 2, dispersedOffsetY = (320 - a.height * dispersedScale) / 2;
        a.resize(480, 320);
        check(Math.abs(p.anchorX - dispersedX * dispersedScale - dispersedOffsetX) < 1e-8 &&
            Math.abs(p.anchorY - dispersedY * dispersedScale - dispersedOffsetY) < 1e-8, "dispersed arrangements remap their targets coherently on resize too");
        a.reform(); advance(a); check(!a.dispersed && a.particles.some(p => p.active), "reform restores the current normalized source");
        a.setLayoutPaused(true); const width = a.canvas.width; a.pendingSize = { width: 500, height: 220 }; a.update(0.016);
        check(a.canvas.width === width && a.pendingSize, "camera transition layout freeze avoids transient backing-store reallocations");
        a.canvas.style.width = "500px"; a.canvas.style.height = "220px";
        a.setLayoutPaused(false); a.update(0.016);
        check(a.width === 500 && a.height === 220 && !a.pendingSize, "final layout applies one responsive target update");
        a.intersecting = false; a.pendingSize = { width: 320, height: 240 }; a.update(0.016);
        check(a.width === 320 && !a.pendingSize, "first visible geometry resolves before intersection gating to avoid hidden-window deadlock"); a.intersecting = true;
        const preservedWidth = a.canvas.width; a.pendingSize = { width: 0, height: 0 }; a.update(0.016);
        check(a.canvas.width === preservedWidth && a.width === 320, "hidden zero-size observations do not erase retained local geometry or backing stores");
        const oldMotion = a.motion, reduced = new EventTarget(); reduced.matches = true; a.motion = a.visuals.motion = reduced;
        a.form(proceduralShape("diamond")); a.update(0); a.render();
        check(!a.moving.size && !a.visuals.active.size && a.particles.filter(p => p.active).every(p => p.x === p.targetX && p.y === p.targetY), "reduced motion resolves local shapes without spring travel");
        a.pulse({ radius: 5 }); check(!a.visuals.active.size, "reduced motion skips temporary local pulses"); a.motion = a.visuals.motion = oldMotion;
        a.setAccent("#00aaff"); a.setGlow(0.4, 12); advance(a);
        check(a.particles.some(p => p.active && p.visual?.color === "rgb(0, 170, 255)") && a.glow.width === 64, "accent interpolation reuses a bounded cached glow sprite");
        a.configure({ background: null }); advance(a); a.render();
        check(a.ctx.getImageData(0, 0, 1, 1).data[3] === 0, "transparent visualizations preserve transparent background pixels");
        a.configure({ background: [8, 8, 8], baseColor: [238, 238, 238] }); advance(a);
        check(a.ctx.getImageData(0, 0, 1, 1).data[0] === 8, "RGB array settings normalize to valid Canvas colors");
        check(snapshot(desktop) === desktopState && desktop.particleOwners.size === owners, "local morphs resize pointer effects and visuals leave desktop physics and ownership untouched");
        let invalid = 0;
        for (const patch of [{ count: Infinity }, { radius: -1 }, { accentColor: "invalid" }, { density: 2 }, { stiffness: 9999 }]) { try { a.configure(patch); } catch { invalid++; } }
        try { a.form({ aspect: 1, points: [{ x: NaN, y: 1 }] }); } catch { invalid++; }
        check(invalid === 6, "invalid inputs fail without mutating local settings or shape state");
        const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect x="10" y="10" width="180" height="80" fill="white"/></svg>'], { type: "image/svg+xml" });
        const shape = await loadLocalShape(svg); check(shape.aspect === 2 && shape.points.length > 0, "static local SVG sampling preserves artwork aspect");
        check((await loadLocalShape(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }))).aspect === 2,
            "local SVG assets accept standard MIME charset parameters");
        const image = document.createElement("canvas"); image.width = 100; image.height = 50;
        const ctx = image.getContext("2d"), gradient = ctx.createLinearGradient(0, 0, 100, 0); gradient.addColorStop(0, "#000"); gradient.addColorStop(1, "#fff"); ctx.fillStyle = gradient; ctx.fillRect(0, 0, 100, 50);
        const luminance = sampleLocalImage(image, { mode: "luminance" });
        check(new Set(luminance.points.map(p => p.brightness)).size > 10, "luminance sampling retains tonal detail rather than flattening silhouettes");
        const png = await new Promise(resolve => image.toBlob(resolve, "image/png"));
        check((await loadLocalShape(png, { mode: "ink" })).points.length > 0, "local PNG and luminance/ink sampling use native image decoding");
        const currentShape = a.shape; invalid = 0;
        for (const source of ["https://example.org/image.png", "/missing-local-image.png", new Blob(["broken"], { type: "image/png" }), new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: "image/svg+xml" })]) {
            try { await a.load(source); } catch { invalid++; }
        }
        check(invalid === 4 && a.shape === currentShape, "invalid unavailable external and active SVG assets preserve the last valid visualization");
        const pending = a.load(svg).catch(error => error.name); a.form(proceduralShape("hexagon")); await pending;
        check(a.shape.points.length === 1600, "a pending image cannot replace a newer requested symbol");
        a.dispose(); b.dispose();
        check(a.disposed && !a.particles.length && !a.visuals.members.size && !a.visuals.active.size && !a.canvas.width && !a.glow.width && !localParticleScheduler.views.has(a), "dispose releases timelines pool observers scheduler and Canvas backing resources");
        a.form(proceduralShape("circle")); a.update(1); check(!a.particles.length, "disposed instances cannot be revived by stale commands");
    } finally { a.dispose(); b.dispose(); a.canvas.remove(); b.canvas.remove(); desktopCanvas.remove(); }
}

async function productionChecks() {
    const frame = document.querySelector("iframe");
    await new Promise(resolve => { frame.onload = resolve; frame.src = "../index.html?boot=off&particles=preview"; });
    const doc = frame.contentDocument;
    const ready = new Promise(resolve => frame.contentWindow.addEventListener("test-local-ready", event => resolve(event.detail), { once: true }));
    const script = doc.createElement("script"); script.type = "module";
    script.textContent = 'import { localPreviewViews } from "./js/local/windowPreview.js"; import { boot } from "./js/main.js"; window.dispatchEvent(new CustomEvent("test-local-ready",{detail:{localPreviewViews,boot}}));'; doc.head.append(script);
    const { localPreviewViews, boot } = await ready; script.remove();
    check(localPreviewViews.length === 2 && doc.querySelectorAll(".desktop-app").length === 11, "loopback-only preview creates two optional local windows without replacing nine apps");
    const [{ entry, view }, second] = localPreviewViews;
    entry.launcher.click(); second.entry.launcher.click();
    await waitFor(() => entry.preview.opacity === 1 && second.entry.preview.opacity === 1 && view.width > 0);
    check(view.external && view.particles !== second.view.particles && !view.particles.some(p => boot.engine.particles.includes(p)), "simultaneous real ParticleWindows keep local and desktop pools isolated");
    const particles = [...view.particles];
    check(view.morphSettings.mode === "orbit" && entry.preview.panel.querySelector("[data-morph-mode]").value === "orbit", "ParticleWindow preview uses the centralized Orbit default");
    entry.preview.panel.querySelector('[data-symbol="diamond"]').click();
    check(view.particles.every((p, i) => p === particles[i]), "window control morphs retain the same particle identities");
    const modeControl = entry.preview.panel.querySelector("[data-morph-mode]"); modeControl.value = "orbit";
    modeControl.dispatchEvent(new Event("change", { bubbles: true })); entry.preview.panel.querySelector('[data-symbol="circle"]').click();
    check(view.choreography.transition?.mode === "orbit", "real window preview selector independently launches Orbit choreography");
    entry.preview.moveTo(entry.preview.geometry.x + 10, entry.preview.geometry.y + 10); entry.preview.resizeTo(500, 360);
    await waitFor(() => view.width > 100 && Math.abs(view.width - view.canvas.clientWidth) < 1 && !view.pendingSize);
    check(view.particles[0] === particles[0] && Math.abs(view.width - view.canvas.clientWidth) < 1, "window movement and resize use local untransformed content dimensions");
    const contentRect = view.canvas.closest(".local-particle-window").getBoundingClientRect(), panelRect = entry.preview.panel.getBoundingClientRect();
    check(contentRect.bottom <= panelRect.bottom && contentRect.top >= entry.preview.panel.querySelector(".window-titlebar").getBoundingClientRect().bottom,
        "local application scroller fits below titlebar without clipping behind window chrome");
    entry.preview.panel.querySelector('[data-window-action="minimize"]').click(); await waitFor(() => !view.visible);
    const paused = snapshot(view), pausedTime = view.choreography.transition?.elapsed; for (let i = 0; i < 10; i++) await tick();
    check(snapshot(view) === paused && view.choreography.transition?.elapsed === pausedTime, "minimized ParticleWindow pauses its local simulation and choreography clock");
    entry.launcher.click(); await waitFor(() => view.visible && entry.preview.opacity === 1);
    check(view.particles[0] === particles[0], "launcher restore resumes the existing local pool");
    entry.preview.panel.querySelector('[data-window-action="maximize"]').click(); await tick();
    const backing = view.canvas.width;
    for (let i = 0; i < 5; i++) await tick();
    check(view.layoutPaused && view.canvas.width === backing, "fullscreen camera morph freezes local backing resolution while HTML transforms it");
    await waitFor(() => entry.preview.panel.dataset.fullscreen === "full" && !view.layoutPaused && !view.pendingSize && Math.abs(view.width - view.canvas.clientWidth) < 1);
    check(Math.abs(view.width - view.canvas.clientWidth) < 1 && view.canvas.width === Math.round(view.width * frame.contentWindow.devicePixelRatio), "fullscreen final local Canvas is sharp at DPR without multiplying camera zoom");
    entry.preview.panel.querySelector('[data-window-action="maximize"]').click(); await waitFor(() => !entry.preview.panel.hasAttribute("data-fullscreen") && !view.layoutPaused);
    check(boot.camera.isIdentity && view.particles[0] === particles[0], "fullscreen restore preserves local pool and exact desktop camera identity");
    entry.preview.panel.querySelector('[data-window-action="close"]').click(); await waitFor(() => !view.visible);
    entry.launcher.click(); await waitFor(() => view.visible && entry.preview.opacity === 1);
    check(view.particles[0] === particles[0], "close and reopen retain local visualization state");
    view.dispose(); check(view.disposed && !view.particles.length, "window visualization can explicitly dispose independently of desktop windows");
    await new Promise(resolve => { frame.onload = resolve; frame.src = "../particle-playground.html"; });
    const localDoc = frame.contentDocument;
    const standaloneReady = new Promise(resolve => frame.contentWindow.addEventListener("test-standalone-ready", event => resolve(event.detail), { once: true }));
    const standaloneScript = localDoc.createElement("script"); standaloneScript.type = "module";
    standaloneScript.textContent = 'import {primary,secondary} from "./js/local/playground.js"; import {localParticleScheduler} from "./js/local/LocalParticleScheduler.js";window.dispatchEvent(new CustomEvent("test-standalone-ready",{detail:{primary,secondary,scheduler:localParticleScheduler}}));'; localDoc.head.append(standaloneScript);
    const standalone = await standaloneReady; standaloneScript.remove();
    check(standalone.scheduler.views.size === 2 && !standalone.primary.external && standalone.primary.particles !== standalone.secondary.particles, "standalone instances share one scheduler with independent pools");
    const morphMode = localDoc.querySelector("[data-morph-mode]"), morphPanel = localDoc.getElementById("morph-settings");
    check(morphMode.value === "orbit" && standalone.primary.morphSettings.mode === "orbit" && standalone.secondary.morphSettings.mode === "direct", "playground primary defaults to Orbit while independent comparison study remains Direct");
    const setting = key => morphPanel.querySelector(`[data-morph="${key}"]`);
    const edit = (key, value) => { setting(key).value = value; setting(key).dispatchEvent(new Event("input", { bubbles: true })); };
    const choose = mode => { morphMode.value = mode; morphMode.dispatchEvent(new Event("input", { bubbles: true })); };
    check(setting("stagger").value === "0.15" && setting("flareIntensity").value === "1" && setting("orbitRotation").value === "180", "Orbit controls display approved preset values");
    edit("stagger", "0.12"); edit("flareIntensity", "0.8"); edit("direction", "-1"); choose("relay");
    check(setting("stagger").value === "0.04" && setting("flareIntensity").value === "0.35" && setting("direction").value === "1" && !setting("formationDuration").closest("label").hidden && setting("orbitDuration").closest("label").hidden, "switching to Relay synchronizes values and mode-specific controls");
    edit("stagger", "0.02"); edit("flareIntensity", "0.2"); choose("orbit");
    check(setting("stagger").value === "0.12" && setting("flareIntensity").closest("label").querySelector("output").value === "0.8" && setting("direction").value === "-1", "switching back restores Orbit custom edits and displayed outputs");
    choose("relay");
    check(setting("stagger").value === "0.02" && setting("flareIntensity").value === "0.2", "Relay custom edits survive an Orbit round trip");
    morphMode.value = "direct"; morphMode.dispatchEvent(new Event("input", { bubbles: true }));
    check(morphPanel.querySelector("details").hidden, "Direct hides decorative choreography parameters");
    morphMode.value = "orbit"; morphMode.dispatchEvent(new Event("input", { bubbles: true }));
    const art = standalone.primary.shape, configuredRadius = standalone.primary.settings.radius;
    morphPanel.querySelector("[data-reset-morph]").click();
    check(standalone.primary.shape === art && standalone.primary.settings.radius === configuredRadius && morphMode.value === "orbit", "Reset Morph Settings preserves artwork and unrelated visual tuning");
    check(setting("stagger").value === "0.15" && setting("flareIntensity").value === "1" && setting("direction").value === "1", "reset synchronizes approved Orbit controls");
    choose("relay");
    check(setting("stagger").value === "0.04" && setting("flareIntensity").value === "0.35", "reset also restores the inactive Relay preset");
    choose("orbit");
    const secondaryShape = standalone.secondary.shape;
    localDoc.querySelector('[data-shape="tree"]').click();
    check(standalone.secondary.shape === secondaryShape && standalone.primary.shape.points.length > 0, "playground shape buttons change only their own visualization");
    const count = localDoc.querySelector('[data-setting="count"]'); count.value = "600"; count.dispatchEvent(new Event("input", { bubbles: true }));
    check(standalone.primary.settings.count === 600 && count.closest("label").querySelector("output").value === "600", "live count tuning updates renderer budget and accessible output");
    localDoc.querySelector('[type="reset"]').click();
    check(standalone.primary.settings.count === 1200, "playground reset restores reusable local defaults");
    await waitFor(() => !standalone.primary.needsFrame && standalone.scheduler.frameId === null);
    check(standalone.scheduler.frameId === null, "shared standalone scheduler stops requesting frames after visible studies settle");
    standalone.primary.configureMorph({ mode: "orbit" }); localDoc.querySelector('[data-shape="rocket"]').click();
    check(standalone.primary.choreography.transition?.mode === "orbit", "playground defaults and selector can launch Orbit from settled artwork");
    await waitFor(() => !standalone.primary.needsFrame && standalone.scheduler.frameId === null);
    check(!standalone.primary.choreography.transition && standalone.primary.choreography.flare === 0, "shared scheduler shuts down after choreography and natural spring settling");
    standalone.primary.dispose(); standalone.secondary.dispose();
    check(standalone.scheduler.views.size === 0 && standalone.scheduler.frameId === null, "disposing all standalone instances tears down the shared scheduler");
}

export function benchmarkLocalParticles() {
    const report = [];
    for (const count of [256, 1000, 3000]) {
        const view = fixture(count), circle = proceduralShape("circle", count), diamond = proceduralShape("diamond", count);
        view.configure({ density: 1 }); view.form(circle); advance(view);
        const schedules = [];
        for (let i = 0; i < 5; i++) { const start = performance.now(); view.form(i % 2 ? circle : diamond); schedules.push(performance.now() - start); }
        let simulation = 0, rendering = 0;
        for (let i = 0; i < 90; i++) {
            let start = performance.now(); view.update(1 / 120); simulation += performance.now() - start;
            view.dirty = true; start = performance.now(); view.render(); view.ctx.getImageData(0, 0, 1, 1); rendering += performance.now() - start;
        }
        schedules.sort((a, b) => a - b);
        report.push({ count, schedulingMedianMs: schedules[2], simulationMeanMs: simulation / 90, renderingReadbackMeanMs: rendering / 90 });
        view.dispose(); view.canvas.remove();
    }
    return report;
}

try { await runMorphChecks(check); await runLocalChecks(); await productionChecks(); document.getElementById("result").textContent = `PASS (${checks.length})\n${checks.join("\n")}`; }
catch (error) { document.getElementById("result").textContent = `FAIL: ${error.stack}\nPassed: ${checks.join(", ")}`; }
