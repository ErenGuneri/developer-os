import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";

export function runVisualChecks(check) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "width:400px;height:300px";
    document.body.append(canvas);
    const engine = new DotMatrixEngine(canvas);
    engine.resize();
    const effects = engine.visuals;
    effects.motion = { matches: false };
    const p = engine.particles[0], q = engine.particles[1];
    const close = (a, b) => Math.abs(a - b) < 1e-7;
    try {
        engine.render();
        check(!p.visual && effects.active.size === 0, "inactive visuals preserve baseline appearance");
        effects.animate(p, { color: [200, 100, 0], brightness: 2, opacity: 0.4, radius: 3 }, { duration: 1, delay: 0.2, easing: "linear" });
        effects.update(0.1);
        check(p.visual.r === 72, "delay leaves visual unchanged");
        effects.update(0.6);
        check(close(p.visual.r, 136) && close(p.visual.opacity, 0.7) && close(p.visual.radius, 2.1) && close(p.visual.brightness, 1.5), "RGB brightness opacity radius interpolate independently");
        const current = p.visual.radius;
        effects.animate(p, { radius: 1 }, { duration: 1 });
        check(p.visual.radius === current, "interrupt starts at current visual value");
        effects.update(0.2);
        check(p.visual.r > 136 && p.visual.radius < current, "radius interruption leaves color timeline running");
        effects.reset(p, { duration: 1 }); effects.update(1);
        check(!p.visual && !effects.active.size, "reset restores original visual and removes completed tracks");
        effects.animate([p, q], { color: "#abc", opacity: 0.5 }, { duration: 0 });
        check(p.visual.color === "rgb(170, 187, 204)" && q.visual.opacity === 0.5, "selected groups support zero-duration transition");
        effects.pulse(p, { radius: 4 }, { duration: 0.2, hold: 0.1, returnDuration: 0.3 });
        effects.update(0.3);
        check(p.visual.radius === 4, "pulse reaches peak and holds");
        effects.update(0.3);
        check(close(p.visual.radius, 1.2) && p.visual.opacity === 0.5, "pulse restores captured values without resetting other channels");
        effects.reset(undefined, { duration: 0 });
        effects.animate(p, { radius: 4 }, { duration: 1, easing: "linear" });
        effects.animate(q, { radius: 4 }, { duration: 1, easing: "linear" });
        // Advance one timeline in smaller steps, then compare with a fresh one.
        for (let i = 0; i < 30; i++) effects.update(1 / 60);
        const atHalf = p.visual.radius;
        effects.reset(undefined, { duration: 0 });
        effects.animate(p, { radius: 4 }, { duration: 1, easing: "linear" }); effects.update(0.5);
        check(close(p.visual.radius, atHalf), "visual timeline is frame-rate independent");
        const physical = [p.x, p.y, p.homeX, p.homeY, p.velocityX, p.velocityY, p.targetX, p.targetY];
        effects.update(0.1);
        check(physical.every((v, i) => v === [p.x, p.y, p.homeX, p.homeY, p.velocityX, p.velocityY, p.targetX, p.targetY][i]), "visual updates never write physical state");
        engine.formShape("visual-owner", [{ x: p.homeX, y: p.homeY }], { dissolve: true });
        effects.update(0);
        check(!p.visual && effects.animate("visual-owner", { radius: 9 }) === 0, "owned shape particles take priority and reject visual effects");
        engine.render();
        engine.releaseShape("visual-owner");
        for (let i = 0; i < 120; i++) engine.update(1 / 60);
        check(!p.visual && !engine.particleOwners.has(p), "dissolve cannot resurrect a cancelled visual overlay");
        effects.animate(undefined, { color: "#fff" }, { duration: 0 });
        check(engine.particles.every(dot => dot.visual?.r === 255), "whole-grid transition targets all free particles");
        engine.resize(); effects.update(0);
        check(!effects.active.size && !effects.touched.size && engine.particles.every(dot => !dot.visual), "resize discards old visual states and tracks");
        check(effects.animate(p, { radius: 5 }) === 0, "stale particle references are ignored after resize");
        const fresh = engine.particles[0];
        effects.motion.matches = true;
        effects.animate(fresh, { radius: 3 }, { duration: 10, delay: 10 });
        check(fresh.visual.radius === 3 && !effects.active.size, "reduced motion applies one-shot endpoint immediately");
        effects.pulse(fresh, { radius: 9 }, { duration: 10 });
        check(fresh.visual.radius === 3 && !effects.active.size, "reduced motion skips temporary pulse");
        effects.reset(undefined);
        check(!fresh.visual, "reduced motion reset restores original appearance immediately");
        let invalid = false;
        try { effects.animate(fresh, { opacity: NaN }); } catch { invalid = true; }
        check(invalid && !fresh.visual, "invalid visual input is rejected before mutation");
        effects.motion.matches = false;
        effects.animate(fresh, { color: "#f00", radius: 5 }, { duration: 0 });
        engine.formShape("completed-overlay", [{ x: fresh.homeX, y: fresh.homeY }]);
        engine.update(0);
        check(!fresh.visual && !effects.touched.has(fresh), "ownership cancels completed overlays as well as active tracks");
    } finally {
        effects.clear(); canvas.remove();
    }
}
