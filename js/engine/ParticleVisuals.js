export const visualEasings = Object.freeze({
    linear: t => t,
    smooth: t => t * t * (3 - 2 * t),
    easeOut: t => 1 - (1 - t) ** 3
});

export function parseVisualColor(color) {
    if (Array.isArray(color) && color.length === 3 && color.every(Number.isFinite)) {
        return color.map(value => Math.max(0, Math.min(255, value)));
    }
    if (typeof color !== "string") throw new TypeError("Use RGB arrays, #RGB, #RRGGBB or rgb(r,g,b).");
    let hex = color.match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1];
    if (hex) {
        if (hex.length === 3) hex = [...hex].map(c => c + c).join("");
        return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    }
    const rgb = color.match(/^rgb\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i);
    if (rgb) return parseVisualColor(rgb.slice(1).map(Number));
    throw new TypeError("Unsupported particle color format.");
}

const channels = ["r", "g", "b", "brightness", "opacity", "radius"];

// A render-only overlay. Physical particles, ownership and baseline properties
// are never written here. Each property has its own interruptible timeline.
export class ParticleVisuals {
    constructor(engine) {
        this.engine = engine;
        this.active = new Map();
        this.touched = new Set();
        this.pool = engine.particles;
        this.members = new Set(this.pool);
        this.motion = window.matchMedia("(prefers-reduced-motion: reduce)");
        this.batchDepth = 0;
    }

    clear() {
        for (const particle of this.touched) particle.visual = null;
        this.active.clear();
        this.touched.clear();
        this.pool = this.engine.particles;
        this.members = new Set(this.pool);
    }

    selection(selection) {
        if (this.pool !== this.engine.particles) this.clear();
        if (selection === undefined) return this.pool;
        if (typeof selection === "string") return this.engine.getShapeParticles(selection);
        return this.members.has(selection) ? [selection] : selection?.[Symbol.iterator] ? selection : [];
    }

    animate(selection, properties, options = {}) {
        return this.schedule(selection, properties, options, false);
    }

    pulse(selection, properties, options = {}) {
        return this.schedule(selection, properties, options, true);
    }

    reset(selection, options = {}) {
        return this.schedule(selection, null, options, false);
    }

    batch(action) {
        this.batchDepth++;
        try { return action(); }
        finally { if (--this.batchDepth === 0) this.update(0); }
    }

    // Cancel only channels still belonging to the source. Newer/manual effects
    // retain their tracks and values. Restoration uses the same visual timeline.
    cancelSource(source, { restore = false, originals = false, duration = 0.25, easing = "smooth" } = {}) {
        if (!Number.isFinite(duration) || duration < 0) throw new RangeError("Invalid visual restoration duration.");
        const ease = typeof easing === "function" ? easing : visualEasings[easing];
        if (!ease) throw new TypeError("Unknown visual easing.");
        const matches = typeof source === "function" ? source : value => value === source;
        let count = 0;
        for (const particle of this.touched) {
            const state = particle.visual;
            if (!state?.sources || this.engine.particleOwners.has(particle)) continue;
            let tracks = this.active.get(particle);
            const rgb = originals ? parseVisualColor(particle.originalVisual.color) : null;
            for (const key of channels) {
                const owner = state.sources[key];
                if (!owner || !matches(owner)) continue;
                tracks?.delete(key);
                if (restore) {
                    if (!tracks) this.active.set(particle, tracks = new Map());
                    const index = channels.indexOf(key);
                    const to = originals ? (index < 3 ? rgb[index] : key === "brightness" ? 1 : particle.originalVisual[key]) : state.starts[key];
                    tracks.set(key, { from: state[key], to, elapsed: 0, duration, delay: 0, returnDuration: 0, hold: 0, easing: ease, pulse: false });
                }
                count++;
            }
        }
        if (!this.batchDepth) this.update(0);
        return count;
    }

    schedule(selection, properties, options, pulse) {
        const duration = options.duration ?? 0.6;
        const delay = options.delay ?? 0;
        const returnDuration = options.returnDuration ?? duration;
        const hold = options.hold ?? 0;
        if (![duration, delay, returnDuration, hold].every(v => Number.isFinite(v) && v >= 0)) throw new RangeError("Visual timing must be finite nonnegative seconds.");
        const easing = typeof options.easing === "function" ? options.easing : visualEasings[options.easing ?? "smooth"];
        if (!easing) throw new TypeError("Unknown visual easing.");
        const requested = {};
        if (properties?.color !== undefined) {
            [requested.r, requested.g, requested.b] = parseVisualColor(properties.color);
        }
        for (const key of ["brightness", "opacity", "radius"]) {
            if (properties?.[key] === undefined) continue;
            if (!Number.isFinite(properties[key])) throw new TypeError("Visual properties must be finite.");
            requested[key] = Math.max(0, key === "opacity" ? Math.min(1, properties[key]) : properties[key]);
        }
        let count = 0;
        for (const particle of this.selection(selection)) {
            if (!this.members.has(particle) || this.engine.particleOwners.has(particle)) continue;
            const original = particle.originalVisual;
            if (!particle.visual) {
                const [r, g, b] = parseVisualColor(original.color);
                particle.visual = { r, g, b, brightness: 1, opacity: original.opacity, radius: original.radius, color: original.color };
            }
            const state = particle.visual;
            let target = requested;
            if (properties === null) {
                const [r, g, b] = parseVisualColor(original.color);
                target = { r, g, b, brightness: 1, opacity: original.opacity, radius: original.radius };
            }
            let tracks = this.active.get(particle);
            if (!tracks) this.active.set(particle, tracks = new Map());
            for (const key of channels) {
                if (target[key] === undefined) continue;
                if (options.source) {
                    (state.sources ??= {})[key] = options.source;
                    (state.starts ??= {})[key] = state[key];
                } else if (state.sources) {
                    state.sources[key] = null;
                    delete state.starts[key];
                }
                tracks.set(key, { from: state[key], to: target[key], elapsed: 0, duration, delay, returnDuration, hold, easing, pulse });
            }
            this.touched.add(particle);
            count++;
        }
        if (!this.batchDepth && (this.motion.matches || (duration === 0 && delay === 0))) this.update(0);
        return count;
    }

    update(deltaTime) {
        if (this.pool !== this.engine.particles) this.clear();
        const reduced = this.motion.matches;
        for (const [particle, tracks] of this.active) {
            if (this.engine.particleOwners.has(particle)) { this.protect(particle); continue; }
            const state = particle.visual;
            for (const [key, track] of tracks) {
                track.elapsed += Math.max(0, deltaTime);
                const time = track.elapsed - track.delay;
                if (!reduced && time < 0) continue;
                const end = track.duration + track.hold + track.returnDuration;
                if (reduced || time >= (track.pulse ? end : track.duration)) {
                    state[key] = track.pulse ? track.from : track.to;
                    tracks.delete(key);
                } else if (time <= track.duration) {
                    const t = track.duration ? track.easing(time / track.duration) : 1;
                    state[key] = track.from + (track.to - track.from) * t;
                } else if (time <= track.duration + track.hold) state[key] = track.to;
                else {
                    const t = track.returnDuration ? track.easing((time - track.duration - track.hold) / track.returnDuration) : 1;
                    state[key] = track.to + (track.from - track.to) * t;
                }
            }
            const r = Math.round(Math.min(255, state.r * state.brightness));
            const g = Math.round(Math.min(255, state.g * state.brightness));
            const b = Math.round(Math.min(255, state.b * state.brightness));
            if (state.red !== r || state.green !== g || state.blue !== b) {
                state.red = r; state.green = g; state.blue = b;
                state.color = `rgb(${r}, ${g}, ${b})`;
            }
            if (!tracks.size) {
                this.active.delete(particle);
                const original = particle.originalVisual;
                const rgb = parseVisualColor(original.color);
                if (state.r === rgb[0] && state.g === rgb[1] && state.b === rgb[2] && state.brightness === 1 && state.opacity === original.opacity && state.radius === original.radius) {
                    particle.visual = null;
                    this.touched.delete(particle);
                }
            }
        }
    }

    protect(particle) {
        particle.visual = null;
        this.active.delete(particle);
        this.touched.delete(particle);
    }
}
