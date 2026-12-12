export const defaultMorphMode = "orbit";
export const morphPresets = Object.freeze({
    relay: Object.freeze({ dispersionDuration: 0.25, rotationDuration: 0.4,
        formationDuration: 0.4, relayRotation: 60, direction: 1, stagger: 0.04, flareIntensity: 0.35 }),
    orbit: Object.freeze({ orbitDuration: 1.4, orbitStrength: 0.7,
        orbitRotation: 180, direction: 1, stagger: 0.15, flareIntensity: 1 })
});
// Retain the flat settings interface for callers and per-request overrides.
export const morphSettings = Object.freeze({ ...morphPresets.relay, ...morphPresets.orbit, mode: defaultMorphMode });
export function createMorphPresets() {
    return Object.fromEntries(["direct", "relay", "orbit"].map(mode =>
        [mode, { ...morphSettings, ...morphPresets[mode], mode }]));
}

export function validateMorphSettings(settings) {
    const ranges = { dispersionDuration: [0, 5], rotationDuration: [0, 5], formationDuration: [0, 5],
        relayRotation: [0, 180], orbitDuration: [0, 5], orbitStrength: [0, 1], orbitRotation: [0, 180],
        stagger: [0, 0.3], flareIntensity: [0, 1] };
    if (!["direct", "relay", "orbit"].includes(settings.mode) || ![1, -1].includes(settings.direction)) throw new RangeError("Invalid morph mode or direction.");
    for (const [key, [min, max]] of Object.entries(ranges)) if (!Number.isFinite(settings[key]) || settings[key] < min || settings[key] > max) throw new RangeError(`Invalid morph ${key}.`);
    return settings;
}

// Shared with manual Disperse: keep its original phyllotaxis and hollow radial
// distribution exactly, including the persistent pool index of each member.
export function annularTarget(index, width, height, out) {
    const angle = index * 2.39996323, radius = Math.min(width, height) * (0.3 + (index % 17) / 28);
    out.x = width / 2 + Math.cos(angle) * radius; out.y = height / 2 + Math.sin(angle) * radius;
    return out;
}

const clamp = t => Math.max(0, Math.min(1, t));
const smooth = t => { t = clamp(t); return t * t * t * (10 + t * (-15 + t * 6)); };
const progress = (time, duration) => duration ? clamp(time / duration) : Number(time >= 0);

export class MorphChoreography {
    constructor(view) { this.view = view; this.transition = null; this.flare = 0; }

    start(settings, initialFlare = 0) {
        const view = this.view, records = [], point = {};
        for (let i = 0; i < view.particles.length; i++) {
            const p = view.particles[i]; if (!p.active) continue;
            annularTarget(i, view.width, view.height, point);
            records.push({ p, startX: p.x, startY: p.y, ringX: point.x - view.width / 2, ringY: point.y - view.height / 2 });
        }
        if (!records.length) return;
        const total = settings.mode === "relay" ? settings.dispersionDuration + settings.rotationDuration + settings.formationDuration + settings.stagger
            : settings.orbitDuration + settings.stagger;
        this.transition = { settings: { ...settings }, mode: settings.mode, phase: settings.mode === "relay" ? "dispersion" : "orbit",
            elapsed: 0, total, records, centerX: view.width / 2, centerY: view.height / 2, initialFlare };
        this.update(0); view.invalidate();
    }

    update(dt) {
        const tr = this.transition; if (!tr) return;
        if (this.view.motion.matches) { this.cancel(); return; }
        tr.elapsed = Math.min(tr.total, tr.elapsed + dt);
        if (tr.elapsed >= tr.total) { this.cancel(); return; }
        const s = tr.settings, time = tr.elapsed;
        const whole = progress(time, tr.total), envelope = Math.sin(Math.PI * whole) ** 2;
        this.flare = Math.min(Math.max(tr.initialFlare, s.flareIntensity), tr.initialFlare * (1 - smooth(whole)) + s.flareIntensity * envelope);
        let angle = 0, formation = -1;
        if (tr.mode === "relay") {
            if (time < s.dispersionDuration) tr.phase = "dispersion";
            else if (time < s.dispersionDuration + s.rotationDuration) {
                tr.phase = "rotation";
                const u = progress(time - s.dispersionDuration, s.rotationDuration);
                angle = s.direction * s.relayRotation * Math.PI / 180 * (1 - Math.cos(Math.PI * u / 2));
            } else {
                tr.phase = "formation"; formation = time - s.dispersionDuration - s.rotationDuration;
                const u = progress(formation, s.formationDuration + s.stagger);
                // Continue the relay's angular velocity, then smoothly brake
                // while its influence fades into the destination shape.
                const velocity = s.rotationDuration ? (s.relayRotation * Math.PI / 180) * Math.PI / (2 * s.rotationDuration) : 0;
                angle = s.direction * (s.relayRotation * Math.PI / 180 + velocity * (s.formationDuration + s.stagger) * (u - u * u + u * u * u / 3));
            }
        }
        const cos = Math.cos(angle), sin = Math.sin(angle);
        for (let i = 0; i < tr.records.length; i++) {
            const r = tr.records[i], p = r.p;
            let x, y;
            const delay = tr.records.length > 1 ? s.stagger * i / (tr.records.length - 1) : 0;
            if (tr.mode === "orbit") {
                const u = progress(time - delay, s.orbitDuration), blend = smooth(u);
                const baseX = r.startX + (p.anchorX - r.startX) * blend - tr.centerX;
                const baseY = r.startY + (p.anchorY - r.startY) * blend - tr.centerY;
                const theta = s.direction * s.orbitRotation * Math.PI / 180 * blend;
                const weight = s.orbitStrength * Math.sin(Math.PI * u) ** 2;
                const c = Math.cos(theta), sn = Math.sin(theta);
                x = tr.centerX + baseX + (baseX * c - baseY * sn - baseX) * weight;
                y = tr.centerY + baseY + (baseX * sn + baseY * c - baseY) * weight;
            } else if (tr.phase === "dispersion") {
                const u = smooth(progress(time, s.dispersionDuration));
                x = r.startX + (tr.centerX + r.ringX - r.startX) * u;
                y = r.startY + (tr.centerY + r.ringY - r.startY) * u;
            } else {
                const ringX = tr.centerX + r.ringX * cos - r.ringY * sin;
                const ringY = tr.centerY + r.ringX * sin + r.ringY * cos;
                const u = formation < 0 ? 0 : smooth(progress(formation - delay, s.formationDuration));
                x = ringX + (p.anchorX - ringX) * u; y = ringY + (p.anchorY - ringY) * u;
            }
            p.setTarget(x, y); this.view.moving.add(p);
        }
    }

    remap(scale, offsetX, offsetY) {
        const tr = this.transition; if (!tr) return;
        tr.centerX = tr.centerX * scale + offsetX; tr.centerY = tr.centerY * scale + offsetY;
        for (const r of tr.records) { r.startX = r.startX * scale + offsetX; r.startY = r.startY * scale + offsetY; r.ringX *= scale; r.ringY *= scale; }
    }

    cancel() {
        if (this.transition) for (const { p } of this.transition.records) {
            p.flareColor = null;
            if (p.active) { p.setTarget(p.anchorX, p.anchorY); this.view.moving.add(p); }
        }
        this.transition = null; this.flare = 0; this.view.pointerDirty = true;
    }
}
