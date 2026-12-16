import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";
import { VirtualCamera } from "../js/engine/VirtualCamera.js";
import { BootSequence, bootSettings } from "../js/desktop/BootSequence.js";

export function runBootChecks(check) {
    const fixture = document.createElement("div");
    fixture.style.cssText = "position:fixed;left:0;top:0;width:600px;height:400px";
    fixture.innerHTML = `<canvas style="width:600px;height:400px"></canvas>
        <div id="boot-test-launcher"><button class="desktop-app" style="position:absolute;left:280px;top:190px">Near</button>
        <button class="desktop-app" style="position:absolute;left:15px;top:15px">Far</button></div>
        <div id="boot-test-brand" style="position:absolute;right:30px;bottom:30px;opacity:0.7">Developer OS<br>by Eren Güneri</div>
        <div id="boot-test-windows"></div><p></p><button id="boot-test-skip" hidden>Skip Intro</button>`;
    document.body.append(fixture);
    const engine = new DotMatrixEngine(fixture.querySelector("canvas")); engine.resize();
    const camera = new VirtualCamera({ width: 600, height: 400 }); engine.camera = camera;
    const motion = new EventTarget(); motion.matches = false; engine.visuals.motion = motion;
    const launcher = fixture.querySelector("#boot-test-launcher"), branding = fixture.querySelector("#boot-test-brand");
    const skipButton = fixture.querySelector("#boot-test-skip");
    const outlines = { entries: [{ hovered: true }], suspended: false }, connections = { suspended: false };
    let pointer = true, activations = 0;
    launcher.addEventListener("click", () => activations++);
    const boot = new BootSequence({ engine, camera, launcher, branding, skipButton, outlines, connections,
        windowContainer: fixture.querySelector("#boot-test-windows"), status: fixture.querySelector("p"),
        setPointerEnabled: enabled => { pointer = enabled; } });
    const step = dt => { camera.update(dt); engine.update(dt); boot.update(dt); };
    const advance = seconds => { for (let t = 0; t < seconds - 1e-8; t += 1 / 120) step(Math.min(1 / 120, seconds - t)); };
    const clean = () => camera.isIdentity && !camera.transition && !boot.anchoring && !engine.visuals.active.size &&
        !engine.waves.active.size && engine.particles.every(p => !p.visual) && pointer && !launcher.inert &&
        !outlines.suspended && !connections.suspended && branding.style.opacity === "0.7" &&
        [...launcher.children].every(p => p.style.opacity === "") && !document.documentElement.hasAttribute("data-boot");
    try {
        const physical = engine.particles.map(p => [p.x, p.y, p.homeX, p.homeY, p.velocityX, p.velocityY, p.targetX, p.targetY]);
        check(boot.start() && boot.state === "zoom", "boot starts directly at covered particle before first RAF");
        const ctx = engine.ctx, dpr = engine.pixelRatio;
        check([[0, 0], [599, 0], [0, 399], [599, 399], [300, 200]].every(([x, y]) => {
            const pixel = ctx.getImageData(Math.floor(x * dpr), Math.floor(y * dpr), 1, 1).data;
            return pixel.every(channel => channel === 255);
        }), "first Canvas frame is opaque white at all corners and center with DPR scaling");
        check(camera.zoom > 100 && boot.initialParticle.visual.r === 255 && !engine.particleOwners.size,
            "white coverage comes from a real free particle under extreme camera zoom");
        check(!pointer && launcher.inert && outlines.suspended && connections.suspended &&
            [...launcher.children].every(p => p.style.opacity === "0") && branding.style.opacity === "0" && boot.status.style.opacity === "0",
        "boot gates interaction and hides desktop before visible rendering");
        launcher.querySelector("button").click();
        check(activations === 0 && !outlines.entries[0].hovered, "programmatic launcher activation and stale hover cannot recruit during boot");
        check(!boot.start(), "repeated start during active boot is idempotent");
        const initialZoom = camera.zoom; advance(1);
        check(camera.zoom < initialZoom && camera.zoom > 1 && !boot.wave && !engine.waves.active.size, "logarithmic zoom-out precedes wave activation");
        advance(1.2);
        check(!boot.wave, "radial restoration does not start before ninety percent elapsed zoom time");
        advance(0.1);
        check(boot.wave?.mode === "reset" && boot.wave.origin.x === 300 && boot.wave.origin.y === 200 &&
            boot.wave.propagationDuration === 0.9 && camera.zoom < 1.5, "reset wave overlaps final zoom around ninety percent elapsed duration");
        advance(0.2);
        check(Number(launcher.children[0].style.opacity) > Number(launcher.children[1].style.opacity), "UI near wave origin reveals before distant entries");
        advance(1.1);
        check(boot.reason === "completed" && clean() && boot.elapsed >= 3.4 && boot.elapsed <= 3.8,
            "natural completion reaches exact identity originals and original UI in target total duration");
        check(engine.particles.every((p, i) => physical[i].every((value, j) => value === [p.x, p.y, p.homeX, p.homeY, p.velocityX, p.velocityY, p.targetX, p.targetY][j])),
            "entire boot preserves particle simulation geometry velocity and spring targets");
        launcher.querySelector("button").click(); check(activations === 1, "launcher activation resumes after boot");
        for (const [seconds, state] of [[0, "hold"], [0.6, "zoom"], [2.6, "reveal"]]) {
            boot.settings.holdDuration = 0.2; boot.start(); advance(seconds);
            check(boot.state === state, `skip fixture reaches ${state}`);
            skipButton.click(); check(boot.reason === "skipped" && clean(), `skip ${state} converges to same clean desktop`);
        }
        boot.settings.holdDuration = 0; boot.start(); advance(0.4);
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        check(boot.reason === "skipped" && clean(), "Escape skips active boot and removes capture listeners");
        boot.start(); skipButton.focus();
        skipButton.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        check(boot.reason === "skipped" && clean(), "Escape also skips when Skip Intro itself has keyboard focus");
        motion.matches = true; check(!boot.start() && clean() && boot.reason === "reduced-motion", "reduced motion bypasses initial animation");
        motion.matches = false; boot.start(); advance(2.6); motion.matches = true; motion.dispatchEvent(new Event("change"));
        check(boot.reason === "reduced-motion" && clean(), "live reduced-motion change cleans up active wave and UI");
        motion.matches = false; boot.start(); advance(0.4); engine.resize(); camera.setViewport(600, 400); boot.resize();
        check(boot.reason === "resize" && clean(), "resize during zoom finishes cleanly with regenerated grid");
        boot.start(); advance(2.6); engine.resize(); camera.setViewport(600, 400); boot.resize();
        check(boot.reason === "resize" && clean(), "resize during radial reveal discards stale wave references");
        boot.enabled = false; check(!boot.start() && clean() && boot.reason === "disabled", "boot off path preserves normal desktop");
        boot.enabled = true; const cover = camera.coverParticle; camera.coverParticle = () => { throw Error("fixture failure"); };
        check(!boot.start() && boot.reason === "failed" && clean(), "initialization failure restores UI camera and visuals"); camera.coverParticle = cover;
        boot.start(); advance(3.8); check(clean() && boot.reason === "completed", "clean replay completes without leftover state");
        engine.formShape("boot-owned", [{ x: 100, y: 100 }]);
        check(!boot.start() && !boot.active && engine.getShapeParticles("boot-owned").length === 1, "replay never steals particles from existing shapes");
        document.documentElement.dataset.boot = "pending";
        check(!boot.start() && !document.documentElement.hasAttribute("data-boot") && boot.reason === "unavailable",
            "unavailable initial grid clears pending loading background without disturbing ownership");
        check(boot.settings.zoomDuration === bootSettings.zoomDuration, "boot timings remain local configuration without global default changes");
    } finally { boot.destroy(); fixture.remove(); }
}

export async function runProductionBootChecks(iframe, check, tick) {
    const loaded = new Promise(resolve => { iframe.onload = resolve; });
    iframe.src = "../index.html?boot=preview";
    await loaded;
    const doc = iframe.contentDocument;
    const deadline = performance.now() + 5000;
    while (!doc.querySelector(".desktop-app")) {
        if (performance.now() >= deadline) throw Error("Production boot did not mount its launchers");
        await new Promise(resolve => requestAnimationFrame(resolve));
    }
    const ready = new Promise(resolve => iframe.contentWindow.addEventListener("test-boot-ready", event => resolve(event.detail), { once: true }));
    const bridge = doc.createElement("script");
    bridge.type = "module";
    bridge.textContent = 'import { boot } from "./js/main.js"; window.dispatchEvent(new CustomEvent("test-boot-ready", {detail: boot}));';
    doc.head.append(bridge);
    const boot = await ready;
    bridge.remove();
    check(boot.active && doc.documentElement.dataset.boot === "active" && doc.getElementById("desktop-launcher").inert,
        "production entry automatically starts boot and gates real launcher");
    const button = doc.querySelector(".desktop-app"); button.click();
    check(button.dataset.windowState === "closed" && !boot.engine.particleOwners.size, "real launcher cannot open windows or recruit during boot");
    if (boot.active) await new Promise(resolve => doc.addEventListener("bootcomplete", resolve, { once: true }));
    check(boot.reason === "completed" && boot.camera.isIdentity && !boot.engine.waves.active.size &&
        !boot.engine.visuals.active.size && doc.getElementById("boot-skip").textContent === "Replay Intro",
    "actual desktop completes automatically with clean state and development-only replay");
    button.click(); await tick(120);
    const entry = boot.connections.manager.stack.find(item => item.preview.panel.id === button.getAttribute("aria-controls"));
    const preview = entry.preview;
    check(preview.isOpen && button.dataset.active === "true", "normal production window opens after animated boot");
    const x = preview.geometry.x;
    preview.moveTo(x + 20, preview.geometry.y + 20); preview.resizeTo(450, 300); await tick(2);
    const connection = boot.connections.entries.find(item => item.windowEntry === entry);
    check(preview.geometry.x === x + 20 && preview.geometry.columns * preview.geometry.spacing === 450 && connection.route &&
        connection.x === preview.geometry.x, "post-boot window geometry and connection endpoints remain synchronized");
    entry.maximizeButton.click(); await tick(65);
    check(Math.abs(preview.panel.getBoundingClientRect().width - iframe.clientWidth) < 1, "post-boot fullscreen still fills viewport");
    entry.maximizeButton.click(); await tick(65);
    check(boot.camera.isIdentity && !preview.isMaximized, "post-boot restore returns exact desktop identity");
    preview.panel.querySelector('[data-window-action="close"]').click();
    doc.getElementById("boot-skip").focus(); await tick(180);
    const skip = doc.getElementById("boot-skip");
    skip.click(); check(boot.active, "development-only replay starts again on a clean production desktop");
    skip.click(); check(!boot.active && boot.reason === "skipped", "production replay skip safely restores access");
}
