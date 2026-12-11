import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";
import { VirtualCamera } from "../js/engine/VirtualCamera.js";
import { bindWaveControls } from "../js/playground/waveControls.js";

export async function runRadialChecks(check) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "width:400px;height:300px";
    document.body.append(canvas);
    const engine = new DotMatrixEngine(canvas);
    engine.resize();
    const v = engine.visuals, waves = engine.waves;
    v.motion = { matches: false };
    const p = engine.particles[0], q = engine.particles[5];
    const origin = { x: p.homeX, y: p.homeY };
    const distance = Math.hypot(q.homeX - origin.x, q.homeY - origin.y);
    const close = (a, b) => Math.abs(a - b) < 1e-7;
    const advance = dt => { v.update(dt); waves.update(dt); };
    const clear = () => { waves.reset({ duration: 0 }); v.reset(undefined, { duration: 0 }); };
    const start = extra => waves.start({ origin, selection: [p, q], propagationDuration: 1,
        duration: 0.5, easing: "linear", properties: { brightness: 3 }, ...extra });
    try {
        const physical = [p.x, p.y, p.homeX, p.homeY, p.velocityX, p.velocityY, p.targetX, p.targetY];
        let wave = start();
        advance(0.25);
        check(close(p.visual.brightness, 2) && q.visual.brightness === 1, "wave front delays local transitions by home distance");
        check(close(wave.front.radius, distance / 4) && close(wave.progress, 1 / 6), "wave exposes propagation front and total progress separately");
        check(physical.every((value, i) => value === [p.x, p.y, p.homeX, p.homeY, p.velocityX, p.velocityY, p.targetX, p.targetY][i]), "wave never writes physical state");
        advance(1.25);
        check(wave.done && wave.status === "completed" && wave.progress === 1 && !waves.active.size && !v.active.size, "wave completion removes all active timeline work");
        check(await wave.finished === wave, "completion promise resolves to completed handle");
        waves.reset({ duration: 0 });
        check(!p.visual && !q.visual, "scoped wave reset restores completed effects");
        wave = start({ direction: "inward" }); advance(0.25);
        check(q.visual.brightness === 2 && p.visual.brightness === 1 && close(wave.front.radius, distance * 0.75), "inward wave starts at farthest selected home");
        clear();
        p.x += 200;
        wave = start({ propagationDuration: undefined, speed: distance * 2, delay: 0.2 });
        check(close(wave.propagationDuration, 0.5) && close(v.active.get(q).get("brightness").delay, 0.7), "speed and initial delay use stable home coordinates despite displacement");
        advance(0.1); check(p.visual.brightness === 1, "wave initial delay is respected");
        p.x = physical[0]; clear();
        wave = start({ mode: "pulse", returnDuration: 0.3, hold: 0.1 }); advance(1.9);
        check(!p.visual && !q.visual && wave.done, "traveling pulse returns every particle to captured visuals");
        clear(); start(); advance(0.2);
        const interrupted = p.visual.brightness;
        const newer = start({ properties: { brightness: 0.5, radius: 4 } });
        check(p.visual.brightness === interrupted, "overlapping wave starts from current values without a jump");
        const older = [...waves.active][0]; older.cancel({ restore: true, duration: 0 });
        check(v.active.get(p).has("brightness") && p.visual.brightness === interrupted, "cancelling older wave preserves newer wave channels");
        v.animate(p, { radius: 5 }, { duration: 0 });
        newer.cancel({ restore: true, duration: 0 });
        check(close(p.visual.brightness, interrupted) && p.visual.radius === 5, "wave cancellation restores captured values and preserves unrelated channels");
        waves.reset({ duration: 0 });
        check(p.visual.radius === 5 && p.visual.brightness === 1, "wave reset restores only wave-owned channels");
        clear(); wave = start(); advance(0.2); const frozen = p.visual.brightness;
        wave.cancel(); advance(2);
        check(p.visual.brightness === frozen && wave.status === "cancelled", "cancel without restoration freezes only matching channels");
        clear(); start();
        engine.formShape("wave-window", [{ x: p.homeX, y: p.homeY }]); advance(0.2);
        check(!p.visual && engine.particleOwners.has(p), "new ownership cancels pending wave visual channels");
        const protectedWave = waves.start({ selection: [p, q, q], properties: { color: "#fff" } });
        check(protectedWave.count === 1, "owned particles skipped and selected particles deduplicated");
        engine.releaseShape("wave-window"); advance(3);
        check(!p.visual, "released ownership never resurrects old wave effects");
        for (let i = 0; i < 240; i++) engine.update(1 / 60);
        clear(); start({ selection: [q], origin: { x: -30, y: 700 }, propagationDuration: undefined, speed: 100 });
        check(close([...waves.active][0].maxDistance, Math.hypot(q.homeX + 30, q.homeY - 700)), "off-center world origins use correct viewport-independent distances");
        clear(); start(); for (let i = 0; i < 30; i++) advance(1 / 60);
        const value = p.visual.brightness; clear(); start(); advance(0.5);
        check(close(value, p.visual.brightness), "wave timing is frame-rate independent");
        clear(); wave = start(); engine.resize();
        check(wave.status === "resized" && !waves.active.size && !v.active.size, "resize terminates handles and discards old timelines safely");
        check(waves.start({ selection: [p], properties: { radius: 4 } }).done, "empty and stale selections finish immediately");
        const fresh = engine.particles[0];
        v.motion.matches = true;
        wave = waves.start({ properties: { color: "#fff" }, delay: 20, duration: 20 });
        check(wave.done && fresh.visual.r === 255 && !v.active.size, "reduced motion applies wave transition endpoint immediately");
        waves.start({ mode: "pulse", properties: { radius: 9 } });
        check(fresh.visual.radius === fresh.originalVisual.radius, "reduced motion skips traveling pulse");
        clear(); v.motion.matches = false;
        wave = waves.start({ properties: { radius: 3 } }); advance(0.1); v.motion.matches = true; advance(0);
        check(wave.done && fresh.visual.radius === 3, "mid-wave reduced-motion change finishes safely");
        clear(); v.motion.matches = false;
        let rejected = 0;
        for (const options of [{ speed: 0 }, { duration: -1 }, { origin: { x: NaN, y: 0 } }, { direction: "sideways" }, { properties: { color: "bad" } }]) {
            try { waves.start(options); } catch { rejected++; }
        }
        check(rejected === 5 && !v.active.size && !waves.active.size, "invalid wave inputs fail before mutation");
        const controls = document.createElement("div");
        controls.innerHTML = ["white-gray", "pulse", "color", "inward", "click-origin", "reset"].map(id => `<button id="wave-${id}"></button>`).join("");
        const camera = new VirtualCamera({ width: 400, height: 300 });
        camera.animateTo({ x: 120, y: 90, zoom: 2 }, { duration: 0 });
        bindWaveControls(engine, camera, controls);
        controls.querySelector("#wave-click-origin").click();
        const rect = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new MouseEvent("click", { clientX: rect.left + 240, clientY: rect.top + 170 }));
        const clicked = [...waves.active][0];
        check(clicked.origin.x === 140 && clicked.origin.y === 100, "click-origin preview converts camera screen coordinates into world origin");
        controls.querySelector("#wave-reset").click(); advance(0.3);
        check(!waves.active.size && !v.active.size, "playground reset cancels waves and completes restoration");
        const single = waves.start({ selection: fresh, origin: { x: fresh.homeX, y: fresh.homeY },
            propagationDuration: 1, duration: 0.2, properties: { color: [120, 30, 240], brightness: 1.4, opacity: 0.4, radius: 2 } });
        advance(0.2);
        check(single.done && fresh.visual.r === 120 && fresh.visual.g === 30 && fresh.visual.b === 240 &&
            fresh.visual.brightness === 1.4 && fresh.visual.opacity === 0.4 && fresh.visual.radius === 2,
        "zero-distance wave completes exact RGB brightness opacity and radius targets without artificial travel");
        clear();
        canvas.style.cssText = "width:200px;height:500px"; engine.resize();
        const tall = waves.start({ origin: { x: 100, y: 250 }, propagationDuration: 0.9, mode: "reset" });
        const expected = Math.max(...engine.particles.map(dot => Math.hypot(dot.homeX - 100, dot.homeY - 250)));
        check(tall.count === 250 && close(tall.maxDistance, expected), "selection extent recalculates for tall viewport after resize");
        tall.cancel();
        check((await tall.finished).status === "cancelled", "cancellation resolves completion promise with explicit status");
    } finally { canvas.remove(); }
}
