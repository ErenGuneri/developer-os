import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";
import { VirtualCamera } from "../js/engine/VirtualCamera.js";
import { BootSequence } from "../js/desktop/BootSequence.js";

export function runBootCenteringChecks(check) {
    const fixture = document.createElement("div");
    fixture.style.cssText = "position:fixed;left:0;top:0";
    fixture.innerHTML = '<canvas></canvas><div><button class="desktop-app">App</button></div><aside>Brand</aside><main></main><p></p><button hidden>Skip</button>';
    document.body.append(fixture);
    const canvas = fixture.querySelector("canvas"), engine = new DotMatrixEngine(canvas);
    const camera = new VirtualCamera(); engine.camera = camera;
    const motion = new EventTarget(); motion.matches = false; engine.visuals.motion = motion;
    const boot = new BootSequence({ engine, camera, launcher: fixture.querySelector("div"), branding: fixture.querySelector("aside"),
        windowContainer: fixture.querySelector("main"), status: fixture.querySelector("p"), skipButton: fixture.lastElementChild,
        outlines: { entries: [] }, connections: {}, setPointerEnabled() {} });
    const report = [];
    try {
        // Even/odd grid dimensions exercise offsets on both axes, either axis,
        // exact centering, non-multiple viewport sizes and portrait displays.
        for (const [width, height] of [[600, 400], [1366, 768], [1920, 1080], [360, 780], [620, 400], [620, 420]]) {
            canvas.style.cssText = `width:${width}px;height:${height}px`;
            engine.resize(); camera.setViewport(width, height); camera.reset({ duration: 0 });
            boot.start();
            const particle = boot.initialParticle, startZoom = camera.zoom;
            const dx = particle.homeX - width / 2, dy = particle.homeY - height / 2;
            const pixels = engine.ctx;
            check([[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]].every(([x, y]) =>
                pixels.getImageData(Math.floor(x * engine.pixelRatio), Math.floor(y * engine.pixelRatio), 1, 1).data.every(c => c === 255)),
            `${width}x${height} anchored boot preserves first-frame white corner coverage`);
            let highZoomDrift = 0, oldPeakDrift = 0, maxZoomError = 0, maxProjectionError = 0;
            let lastBlend = 0, monotonic = true, elapsed = 0, previous = camera.worldToScreen(particle.homeX, particle.homeY);
            let finalStep = 0;
            const samples = [];
            for (let frame = 0; frame <= 300; frame++) {
                const time = boot.settings.zoomDuration * frame / 300;
                const dt = time - elapsed; elapsed = time;
                camera.update(dt); engine.update(dt); boot.update(dt);
                const point = camera.worldToScreen(particle.homeX, particle.homeY);
                const t = time / boot.settings.zoomDuration, eased = t * t * (3 - 2 * t);
                const expectedZoom = Math.exp(Math.log(startZoom) * (1 - eased));
                maxZoomError = Math.max(maxZoomError, Math.abs(camera.zoom - expectedZoom) / expectedZoom);
                if (camera.zoom >= boot.settings.anchorReleaseZoom) highZoomDrift = Math.max(highZoomDrift,
                    Math.abs(point.x - width / 2), Math.abs(point.y - height / 2));
                oldPeakDrift = Math.max(oldPeakDrift, Math.abs(dx * eased * expectedZoom), Math.abs(dy * eased * expectedZoom));
                const blend = dx ? (point.x - width / 2) / dx : dy ? (point.y - height / 2) / dy : 0;
                monotonic &&= blend >= lastBlend - 1e-8 && blend >= -1e-8 && blend <= 1 + 1e-8;
                maxProjectionError = Math.max(maxProjectionError, Math.abs(point.x - width / 2 - dx * blend), Math.abs(point.y - height / 2 - dy * blend));
                lastBlend = blend;
                if (frame === 300) finalStep = Math.hypot(point.x - previous.x, point.y - previous.y);
                previous = point;
                if (frame % 30 === 0) samples.push({ time, zoom: camera.zoom, x: point.x, y: point.y });
            }
            // Ensure floating-point summation cannot leave the transition one
            // machine epsilon short of its duration before endpoint assertions.
            camera.update(1e-9); engine.update(1e-9); boot.update(1e-9);
            check(highZoomDrift < 1e-7 && (!dx && !dy || oldPeakDrift > 50), `${width}x${height} high-zoom particle stays centered without amplified offsets`);
            check(monotonic && maxProjectionError < 1e-7 && finalStep < 0.001,
                `${width}x${height} final small offset resolves smoothly without overshoot or endpoint snap`);
            check(maxZoomError < 1e-10, `${width}x${height} logarithmic zoom duration and smooth easing are unchanged`);
            check(camera.isIdentity && !camera.transition && !boot.anchoring &&
                camera.worldToScreen(particle.homeX, particle.homeY).x === particle.homeX &&
                camera.worldToScreen(particle.homeX, particle.homeY).y === particle.homeY,
            `${width}x${height} zoom ends at exact identity before remaining reveal completes`);
            engine.render();
            const matrix = engine.ctx.getTransform(), dpr = engine.pixelRatio;
            check(Math.abs((matrix.a * particle.x + matrix.e) / dpr - particle.homeX) < 1e-8 &&
                engine.particles.every(p => p.x === p.homeX && p.y === p.homeY && p.velocityX === 0 && p.velocityY === 0 && p.targetX === p.homeX && p.targetY === p.homeY),
            `${width}x${height} anchoring preserves physical state and DPR-aware Canvas projection`);
            report.push({ width, height, offset: { x: dx, y: dy }, highZoomDrift, oldPeakDrift, maxZoomError, finalStep, samples });
            boot.finish("skipped");
            check(!boot.anchoring && !engine.visuals.active.size && !engine.waves.active.size && !engine.particles.some(p => p.visual),
                `${width}x${height} anchored cleanup releases all boot state for replay`);
        }
        const output = document.createElement("pre");
        output.id = "boot-centering-report"; output.hidden = true; output.textContent = JSON.stringify(report);
        document.getElementById(output.id)?.remove(); document.body.append(output);
    } finally { boot.destroy(); fixture.remove(); }
}
