export const radialWaveSettings = {
    speed: 600,
    duration: 0.25,
    easing: "smooth"
};

class WaveHandle {
    constructor(system, options) {
        Object.assign(this, options);
        this.system = system;
        // Source tokens never reference this handle or its selected particles.
        this.source = { system };
        this.elapsed = 0;
        this.progress = 0;
        this.propagationProgress = 0;
        this.status = "running";
        this.done = false;
        this.front = { x: this.origin.x, y: this.origin.y, radius: this.direction === "inward" ? this.maxDistance : 0,
            maxRadius: this.maxDistance, direction: this.direction };
        this.finished = new Promise(resolve => { this.resolve = resolve; });
    }

    cancel(options) { return this.system.cancel(this, options); }

    advance(deltaTime) {
        this.elapsed = Math.min(this.totalDuration, this.elapsed + deltaTime);
        this.progress = this.totalDuration ? this.elapsed / this.totalDuration : 1;
        this.propagationProgress = this.propagationDuration ? Math.max(0, Math.min(1, (this.elapsed - this.delay) / this.propagationDuration)) : Number(this.elapsed >= this.delay);
        this.front.radius = this.maxDistance * (this.direction === "inward" ? 1 - this.propagationProgress : this.propagationProgress);
    }

    finish(status) {
        if (this.done) return;
        if (status === "completed") this.advance(this.totalDuration);
        this.status = status;
        this.done = true;
        this.resolve(this);
        this.resolve = null;
    }
}

// Schedules Stage 09 timelines once. Per-frame work is one clock per active
// wave, never a second per-particle simulation or a browser timer.
export class RadialWave {
    constructor(engine) {
        this.engine = engine;
        this.active = new Set();
        this.pool = engine.particles;
    }

    start(options = {}) {
        this.syncPool();
        const { engine } = this;
        const origin = options.origin ?? { x: engine.width / 2, y: engine.height / 2 };
        const speed = options.speed ?? radialWaveSettings.speed;
        const duration = options.duration ?? radialWaveSettings.duration;
        const delay = options.delay ?? 0;
        const returnDuration = options.returnDuration ?? duration, hold = options.hold ?? 0;
        const direction = options.direction ?? "outward", mode = options.mode ?? "transition";
        if (!Number.isFinite(origin.x) || !Number.isFinite(origin.y) || !Number.isFinite(speed) || speed <= 0 ||
            ![duration, delay, returnDuration, hold].every(v => Number.isFinite(v) && v >= 0) ||
            (options.propagationDuration !== undefined && (!Number.isFinite(options.propagationDuration) || options.propagationDuration < 0)) ||
            !["outward", "inward"].includes(direction) || !["transition", "pulse", "reset"].includes(mode)) throw new RangeError("Invalid radial wave parameters.");
        const properties = mode === "reset" ? null : options.properties ?? {};
        const timing = { duration, delay: 0, returnDuration, hold, easing: options.easing ?? radialWaveSettings.easing };
        // Validate visual input even for an empty selection, before mutation.
        engine.visuals.schedule([], properties, timing, mode === "pulse");
        const records = [], seen = new Set();
        let maxDistance = 0;
        for (const particle of engine.visuals.selection(options.selection)) {
            if (seen.has(particle) || !engine.visuals.members.has(particle) || engine.particleOwners.has(particle)) continue;
            seen.add(particle);
            const distance = Math.hypot(particle.homeX - origin.x, particle.homeY - origin.y);
            records.push({ particle, distance });
            maxDistance = Math.max(maxDistance, distance);
        }
        const reduced = engine.visuals.motion.matches;
        const propagationDuration = reduced || maxDistance === 0 ? 0 : options.propagationDuration ?? maxDistance / speed;
        const effectiveDelay = reduced || !records.length ? 0 : delay;
        const totalDuration = reduced || !records.length ? 0 : effectiveDelay + propagationDuration + duration + (mode === "pulse" ? hold + returnDuration : 0);
        const wave = new WaveHandle(this, { origin: { x: origin.x, y: origin.y }, direction, mode, count: records.length,
            maxDistance, propagationDuration, delay: effectiveDelay, totalDuration });
        timing.source = wave.source;
        engine.visuals.batch(() => {
            for (const { particle, distance } of records) {
                const travel = direction === "inward" ? maxDistance - distance : distance;
                timing.delay = effectiveDelay + (maxDistance ? travel / maxDistance * propagationDuration : 0);
                engine.visuals.schedule(particle, properties, timing, mode === "pulse");
            }
        });
        if (totalDuration === 0) wave.finish("completed");
        else this.active.add(wave);
        return wave;
    }

    cancel(wave, options = {}) {
        if (wave.system !== this || wave.done) return false;
        this.engine.visuals.cancelSource(wave.source, options);
        wave.finish("cancelled");
        this.active.delete(wave);
        return true;
    }

    reset(options = {}) {
        this.syncPool();
        this.engine.visuals.cancelSource(source => source.system === this, { ...options, restore: true, originals: true });
        for (const wave of this.active) wave.finish("cancelled");
        this.active.clear();
    }

    invalidate() {
        for (const wave of this.active) wave.finish("resized");
        this.active.clear();
        this.pool = this.engine.particles;
    }

    syncPool() { if (this.pool !== this.engine.particles) this.invalidate(); }

    update(deltaTime) {
        this.syncPool();
        if (!this.active.size) return;
        const dt = Number.isFinite(deltaTime) ? Math.max(0, deltaTime) : 0;
        for (const wave of this.active) {
            wave.advance(dt);
            if (this.engine.visuals.motion.matches || wave.elapsed >= wave.totalDuration) {
                wave.finish("completed");
                this.active.delete(wave);
            }
        }
    }
}
