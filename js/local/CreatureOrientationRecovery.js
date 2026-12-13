const tau = Math.PI * 2;
const smooth = t => t * t * t * (10 + t * (-15 + 6 * t));
export const autoReturnDefaults = Object.freeze({ enabled: true, idleDelay: 2, duration: 1.5 });
export const shortestAngle = (from, to) => ((to - from + Math.PI) % tau + tau) % tau - Math.PI;

// Driven exclusively by the owning canvas tick; cycling and skeletal playback
// have independent clocks. Y is always a phase, never a recovery target.
export class CreatureOrientationRecovery {
    constructor(target, settings = autoReturnDefaults) { this.target = target; this.configure(settings); }
    configure(patch) {
        const next = { ...autoReturnDefaults, ...this.settings, ...patch };
        if (typeof next.enabled !== "boolean" || !Number.isFinite(next.idleDelay) || next.idleDelay < 0 || next.idleDelay > 10 ||
            !Number.isFinite(next.duration) || next.duration < 0.1 || next.duration > 5) throw new RangeError("Invalid orientation recovery settings.");
        this.settings = next;
        if (!next.enabled) this.cancel();
    }
    cancel() { this.state = null; this.dragging = false; }
    interact(dragging = false) { this.state = { elapsed: 0 }; this.dragging = dragging; }
    release() { this.interact(); }
    get pending() { return Boolean(this.state); }
    update(dt, orientation, speed) {
        if (!this.settings.enabled || !this.state) return false;
        if (this.dragging) return true;
        const state = this.state, before = state.elapsed;
        state.elapsed += dt;
        if (state.elapsed <= this.settings.idleDelay) return true;
        if (!state.start) state.start = { x: orientation.x, z: orientation.z };
        const t = Math.min(1, (state.elapsed - this.settings.idleDelay) / this.settings.duration), eased = smooth(t);
        orientation.x = (state.start.x + shortestAngle(state.start.x, this.target.x) * eased) % tau;
        orientation.z = (state.start.z + shortestAngle(state.start.z, this.target.z) * eased) % tau;
        // Integrate the easing curve exactly, including a tick crossing delay/end.
        const integral = time => {
            const u = Math.max(0, (time - this.settings.idleDelay) / this.settings.duration), v = Math.min(1, u);
            return this.settings.duration * (v ** 6 - 3 * v ** 5 + 2.5 * v ** 4 + Math.max(0, u - 1));
        };
        orientation.y = (orientation.y + speed * (integral(state.elapsed) - integral(before))) % tau;
        if (t === 1) { orientation.x = this.target.x; orientation.z = this.target.z; this.state = null; }
        return true;
    }
}
