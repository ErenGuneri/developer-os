import { LocalParticleCanvas } from "../js/local/LocalParticleCanvas.js";
import { annularTarget } from "../js/local/MorphChoreography.js";
import { proceduralShape, sampleSilhouette } from "../js/local/ShapeSources.js";

function fixture(count = 128) {
    const canvas = document.createElement("canvas"); canvas.style.cssText = "width:320px;height:320px;object-fit:contain"; document.body.append(canvas);
    const view = new LocalParticleCanvas(canvas, { external: true, count, density: 1 });
    view.resizeObserver.disconnect(); view.intersectionObserver.disconnect(); return view;
}
const advance = (view, time) => { for (let t = 0; t < time - 1e-9; t += 1 / 120) view.update(Math.min(1 / 120, time - t)); view.render(); };
const physical = view => view.particles.map(p => [p.x, p.y, p.velocityX, p.velocityY]);
const unchanged = (view, state) => view.particles.every((p, i) => state[i].every((v, j) => v === [p.x, p.y, p.velocityX, p.velocityY][j]));
const close = (a, b) => Math.abs(a - b) < 1e-7;
const exact = view => view.particles.filter(p => p.active).every(p => p.targetX === p.anchorX && p.targetY === p.anchorY);

export async function runMorphChecks(check) {
    const a = fixture(), b = fixture(), circle = proceduralShape("circle"), diamond = proceduralShape("diamond");
    const originalMotion = a.motion;
    try {
        check(a.morphSettings.mode === "orbit" && a.morphSettings.orbitDuration === 1.4 && a.morphSettings.orbitRotation === 180 && a.morphSettings.orbitStrength === 0.7 && a.morphSettings.stagger === 0.15 && a.morphSettings.flareIntensity === 1 && a.morphSettings.direction === 1, "application defaults select the exact approved Orbit preset");
        a.form(circle); a.morph(diamond);
        check(a.choreography.transition?.mode === "orbit", "ordinary application morph requests default to Orbit");
        a.configureMorph({ stagger: 0.11, flareIntensity: 0.8, direction: -1, orbitDuration: 1.8 });
        a.configureMorph({ mode: "relay" });
        check(a.morphSettings.dispersionDuration === 0.25 && a.morphSettings.rotationDuration === 0.4 && a.morphSettings.formationDuration === 0.4 && a.morphSettings.relayRotation === 60 && a.morphSettings.stagger === 0.04 && a.morphSettings.flareIntensity === 0.35 && a.morphSettings.direction === 1, "Relay selects its exact independent approved preset");
        a.configureMorph({ stagger: 0.02, flareIntensity: 0.2, direction: -1, rotationDuration: 0.8 });
        a.configureMorph({ mode: "direct" }); a.configureMorph({ mode: "orbit" });
        check(a.morphSettings.stagger === 0.11 && a.morphSettings.flareIntensity === 0.8 && a.morphSettings.direction === -1 && a.morphSettings.orbitDuration === 1.8, "Orbit session edits survive switching through Direct and Relay");
        a.morph(circle, { mode: "relay", stagger: 0, flareIntensity: 0, direction: 1 });
        check(a.choreography.transition.settings.rotationDuration === 0.8 && a.choreography.transition.settings.stagger === 0 && a.morphSettings.mode === "orbit" && a.morphPresets.relay.stagger === 0.02, "per-request alternate-mode overrides use that preset without mutating saved edits or selection");
        check(b.morphSettings.orbitDuration === 1.4 && b.morphPresets.relay.rotationDuration === 0.4, "preset edits are isolated between canvas instances");
        const art = a.shape, snapshot = a.choreography.transition;
        a.resetMorphSettings();
        check(a.shape === art && a.choreography.transition === snapshot && a.morphSettings.mode === "orbit" && a.morphSettings.stagger === 0.15 && a.morphSettings.flareIntensity === 1 && a.morphSettings.direction === 1 && a.morphSettings.orbitDuration === 1.4 && a.morphPresets.relay.stagger === 0.04 && a.morphPresets.relay.flareIntensity === 0.35 && a.morphPresets.relay.direction === 1 && a.morphPresets.relay.rotationDuration === 0.4, "reset restores both approved presets selects Orbit and retains artwork and in-flight snapshot");
        a.configureMorph({ mode: "direct" }); b.configureMorph({ mode: "direct" });
        a.form(circle); b.form(circle); advance(a, 2); advance(b, 2);
        a.morph(diamond); b.form(diamond);
        check(a.morphSettings.mode === "direct" && !a.choreography.transition && a.particles.every((p, i) => p.targetX === b.particles[i].targetX && p.targetY === b.particles[i].targetY), "explicit Direct preserves the original form assignment exactly");
        advance(a, 0.2); advance(b, 0.2);
        check(unchanged(a, physical(b)), "Direct retains identical original spring trajectories");
        b.configureMorph({ mode: "relay" }); b.resize(0, 0); b.morph(circle);
        check(!b.choreography.transition, "unmeasured initial application canvases do not schedule decorative choreography");
        a.configureMorph({ mode: "relay" }); a.form(circle);
        check(!a.choreography.transition, "initial form and internal direct form never accidentally decorate");
        advance(a, 2); const identities = [...a.particles], start = physical(a);
        a.morph(diamond);
        check(unchanged(a, start) && a.particles.every((p, i) => p === identities[i]), "Relay starts continuously with stable identity position and velocity");
        check(a.choreography.transition.phase === "dispersion" && a.shape.points.length === diamond.points.length, "Relay stores destination independently of its intermediate formation");
        a.choreography.update(0.25);
        const point = {};
        check(a.choreography.transition.phase === "rotation" && a.particles.every((p, i) => {
            annularTarget(i, a.width, a.height, point); return close(p.targetX, point.x) && close(p.targetY, point.y);
        }), "Relay reaches the exact original manual Disperse annular distribution");
        const record = a.choreography.transition.records[0], radial = Math.hypot(record.ringX, record.ringY);
        a.choreography.update(0.2);
        check(close(Math.hypot(record.p.targetX - 160, record.p.targetY - 160), radial) && !close(record.p.targetY, 160 + record.ringY), "relay rotation changes actual targets while retaining the recognizable annular radius");
        a.choreography.update(0.2 - 1e-6); const beforeAngle = Math.atan2(record.p.targetY - 160, record.p.targetX - 160);
        a.choreography.update(2e-6); const afterAngle = Math.atan2(record.p.targetY - 160, record.p.targetX - 160);
        check(a.choreography.transition.phase === "formation" && Math.abs(afterAngle - beforeAngle) < 1e-4, "relay angular flow blends continuously across rotation/formation boundary");
        advance(a, 3);
        check(!a.choreography.transition && a.choreography.flare === 0 && exact(a) && !a.moving.size && !a.visuals.active.size, "Relay ends at exact destination then settles without temporary effects or clock work");
        for (const [time, phase] of [[0.1, "dispersion"], [0.45, "rotation"], [0.85, "formation"]]) {
            a.form(circle); advance(a, 2); a.morph(sampleSilhouette("rocket")); advance(a, time);
            check(a.choreography.transition.phase === phase, `interruption fixture reaches relay ${phase}`);
            const state = physical(a); a.morph(sampleSilhouette("fish"));
            check(unchanged(a, state), `interrupting relay ${phase} preserves current motion`);
            advance(a, 4);
            check(a.shape.aspect === 1.6 && exact(a) && !a.choreography.transition, `latest destination wins after relay ${phase} interruption`);
        }
        a.configureMorph({ mode: "orbit", stagger: 0 }); a.form(circle); advance(a, 2); a.morph(diamond);
        a.choreography.update(0.7);
        const orbital = a.choreography.transition.records.find(r => Math.hypot(r.startX - r.p.anchorX, r.startY - r.p.anchorY) > 5);
        const lineX = (orbital.startX + orbital.p.anchorX) / 2, lineY = (orbital.startY + orbital.p.anchorY) / 2;
        check(a.choreography.transition.phase === "orbit" && Math.hypot(orbital.p.targetX - lineX, orbital.p.targetY - lineY) > 2, "Orbit follows curved targets without a distinct intermediate hold");
        const orbitalState = physical(a); a.morph(sampleSilhouette("tree"));
        check(unchanged(a, orbitalState), "rapid Orbit interruption preserves particle velocity and position");
        advance(a, 4); check(exact(a) && !a.choreography.transition, "Orbit ends at exact destination and drops its temporary paths");
        a.form(circle); advance(a, 2); a.configureMorph({ orbitStrength: 0 }); a.morph(diamond); a.choreography.update(0.7);
        const zero = a.choreography.transition.records[0];
        check(close(zero.p.targetX, (zero.startX + zero.p.anchorX) / 2), "zero orbit strength gives the unbent smooth interpolation");
        const directions = [];
        for (const direction of [1, -1]) {
            a.form(circle); advance(a, 2); a.configureMorph({ orbitStrength: 0.65, direction }); a.morph(diamond); a.choreography.update(0.7);
            const r = a.choreography.transition.records[0], x = (r.startX + r.p.anchorX) / 2 - 160, y = (r.startY + r.p.anchorY) / 2 - 160;
            directions.push(x * (r.p.targetY - 160) - y * (r.p.targetX - 160));
        }
        check(directions[0] > 0 && directions[1] < 0, "Orbit direction reverses coherent angular flow");
        a.configureMorph({ mode: "relay", direction: 1 }); a.morph(circle); advance(a, 0.2);
        const configuredTransition = a.choreography.transition, configuredTime = configuredTransition.elapsed;
        a.configure({ radius: 1.8, accentColor: "#2585ff", glowIntensity: 0.3 });
        check(a.choreography.transition === configuredTransition && configuredTransition.elapsed === configuredTime, "visual tuning during choreography preserves its clock and valid destination");
        a.configureMorph({ flareIntensity: 0 }); a.update(0);
        check(a.choreography.flare === 0 && a.choreography.transition, "setting live flare intensity to zero removes only the temporary render accent");
        a.configureMorph({ dispersionDuration: 0, rotationDuration: 0, formationDuration: 0, stagger: 0 }); a.morph(diamond);
        check(!a.choreography.transition && exact(a), "zero phase durations resolve safely without lingering intermediate work");
        a.resetMorphSettings();
        a.configureMorph({ mode: "relay", stagger: 0.04, orbitStrength: 0.65 });
        a.form(circle); advance(a, 2); a.morph(diamond); advance(a, 0.3);
        const elapsed = a.choreography.transition.elapsed, state = physical(a); a.setVisible(false); advance(a, 1);
        check(a.choreography.transition.elapsed === elapsed && unchanged(a, state), "hidden and minimized choreography clocks pause with their simulation");
        a.setVisible(true); a.update(0.05);
        check(close(a.choreography.transition.elapsed, elapsed + 0.05), "resume advances only the new visible delta rather than hidden wall time");
        const old = a.choreography.transition.records[0], oldRingX = old.ringX;
        a.resize(640, 480);
        check(close(old.ringX, oldRingX * 1.5) && a.particles[0] === identities[0], "resize remaps active intermediate paths with the same uniform object-fit transform");
        a.setLayoutPaused(true); a.pendingSize = { width: 900, height: 500 }; a.update(0.05);
        check(a.width === 640 && a.choreography.transition, "fullscreen layout freeze keeps choreography in the retained local coordinate system");
        a.canvas.style.width = "900px"; a.canvas.style.height = "500px"; a.setLayoutPaused(false); a.update(0.05);
        check(a.width === 900 && a.choreography.transition.records.every(r => Number.isFinite(r.p.targetX)), "fullscreen final layout retains finite continuous paths");
        a.configure({ count: 256, density: 0.5 });
        check(!a.choreography.transition && exact(a) && a.particles.filter(p => p.active).length === 128, "count/density changes safely finish at the latest destination without a decorative restart");
        a.morph({ aspect: 1, points: [{ x: 0.5, y: 0.5, brightness: 0.3, opacity: 0.4 }] }); advance(a, 4);
        check(a.particles.filter(p => p.active).length === 1 && exact(a), "different visible particle counts complete and fade excess members safely");
        a.configure({ background: null, glowIntensity: 0 });
        a.morph({ aspect: 1, points: [{ x: 0.5, y: 0.5, brightness: 0.2, opacity: 0.4 }] });
        const accent = a.particles.find(p => p.active);
        a.visuals.animate(accent, { color: [100, 40, 20], brightness: 0.3, opacity: 0.4, radius: 4 }, { duration: 0 });
        a.choreography.update(0.8); a.dirty = true; a.render();
        check(a.choreography.flare > 0 && accent.visual.r === 100 && accent.visual.brightness === 0.3 && accent.visual.opacity === 0.4,
            "flare is render-owned and preserves luminance RGB opacity radius and unrelated visual channels");
        check(Math.abs(a.ctx.getImageData(Math.floor(accent.x * a.dpr), Math.floor(accent.y * a.dpr), 1, 1).data[3] - 102) <= 1,
            "flare changes color intensity without adding body opacity");
        advance(a, 4);
        check(a.choreography.flare === 0 && accent.visual.r === 100 && accent.visual.brightness === 0.3 && !accent.flareColor, "flare cleanup restores the configured rendering while preserving newer visual animation results");
        a.configureMorph({ flareIntensity: 0 }); a.morph(circle); a.choreography.update(0.8);
        check(a.choreography.flare === 0, "zero flare intensity completely disables the temporary accent");
        a.disperse();
        check(!a.choreography.transition && a.dispersed && a.shape.points.length === circle.points.length, "manual Disperse cancels choreography without replacing the actual destination shape");
        a.reform(); check(!a.dispersed && !a.choreography.transition && exact(a), "manual Reform retains its original direct behavior");
        a.morph(diamond); const artwork = a.shape, brightness = a.settings.brightness; a.resetMorphSettings();
        check(a.shape === artwork && a.settings.brightness === brightness, "resetting morph settings preserves loaded artwork and permanent visualization settings");
        a.configureMorph({ mode: "orbit" }); a.morph(circle);
        const reduced = new EventTarget(); reduced.matches = true; a.motion = a.visuals.motion = reduced; a.update(0); a.render();
        check(!a.choreography.transition && a.choreography.flare === 0 && exact(a) && !a.moving.size, "reduced motion resolves the destination and clears all decorative work");
        a.motion = a.visuals.motion = originalMotion;
        const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="white"/></svg>'], { type: "image/svg+xml" });
        a.configureMorph({ mode: "relay" }); await a.load(svg);
        check(a.choreography.transition.mode === "relay" && a.shape.aspect === 2, "successfully decoded images respect the selected morph mode");
        const valid = a.shape, active = a.choreography.transition;
        try { await a.load(new Blob(["invalid"], { type: "image/png" })); } catch { /* Expected invalid asset. */ }
        check(a.shape === valid && a.choreography.transition === active, "invalid image loads preserve the current valid transition");
        const pending = a.load(svg).catch(error => error.name); a.morph(circle); await pending;
        check(a.shape.aspect === 1 && a.shape.points.length === circle.points.length, "stale image loads cannot restore an outdated shape or transition");
        let invalid = 0;
        try { a.morph(diamond, { mode: "invalid" }); } catch { invalid++; }
        try { a.configureMorph({ direction: 0 }); } catch { invalid++; }
        check(invalid === 2 && a.shape.points.length === circle.points.length, "invalid choreography input leaves the valid visualization intact");
        a.reset(); advance(a, 3);
        check(!a.choreography.transition && !a.moving.size && !a.visuals.active.size && !a.needsFrame, "full reset cancels choreography restores defaults and lets the scheduler shut down");
        a.configureMorph({ mode: "relay" }); a.morph(diamond); a.dispose();
        check(!a.choreography.transition && a.choreography.flare === 0 && !a.particles.length, "disposal clears transition records and temporary visual state");
    } finally { a.motion = a.visuals.motion = originalMotion; a.dispose(); b.dispose(); a.canvas.remove(); b.canvas.remove(); }
}

export function benchmarkMorphs() {
    const report = [];
    for (const count of [1000, 3000, 8000]) for (const mode of ["direct", "relay", "orbit"]) {
        const view = fixture(count), circle = proceduralShape("circle", count), diamond = proceduralShape("diamond", count);
        view.form(circle); advance(view, 2); view.configureMorph({ mode });
        const timings = [];
        for (let i = 0; i < 3; i++) { const start = performance.now(); view.morph(diamond); timings.push(performance.now() - start); }
        let simulation = 0, rendering = 0;
        for (let i = 0; i < 120; i++) {
            let start = performance.now(); view.update(1 / 60); simulation += performance.now() - start;
            view.dirty = true; start = performance.now(); view.render(); view.ctx.getImageData(0, 0, 1, 1); rendering += performance.now() - start;
        }
        timings.sort((a, b) => a - b);
        report.push({ count, mode, schedulingMedianMs: timings[1], simulationMeanMs: simulation / 120, renderingReadbackMeanMs: rendering / 120 });
        view.dispose(); view.canvas.remove();
    }
    return report;
}
