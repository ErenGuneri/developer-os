import { Particle, ParticleState } from "../engine/Particle.js";
import { ParticleVisuals, parseVisualColor } from "../engine/ParticleVisuals.js";
import { validateShape, loadLocalShape, proceduralShape } from "./ShapeSources.js";
import { localParticleScheduler } from "./LocalParticleScheduler.js";
import { MorphChoreography, defaultMorphMode, createMorphPresets, validateMorphSettings, annularTarget } from "./MorphChoreography.js";

export const localParticleSettings = {
    count: 1200, density: 0.75, radius: 1.15, baseColor: "#eeeeee", accentColor: "#2585ff",
    opacity: 0.95, brightness: 1, glowIntensity: 0.22, glowRadius: 7,
    stiffness: 180, damping: 24, duration: 0.4, padding: 24,
    background: "#080808", grid: false, interactive: false, pointerRadius: 48, pointerStrength: 7
};

const unowned = Object.freeze({ has: () => false });
function morton(x, y) {
    const spread = n => { n &= 1023; n = (n | n << 16) & 0x030000ff; n = (n | n << 8) & 0x0300f00f; n = (n | n << 4) & 0x030c30c3; n = (n | n << 2) & 0x09249249; return n; };
    return spread(Math.max(0, Math.min(1023, Math.floor(x * 1023)))) | spread(Math.max(0, Math.min(1023, Math.floor(y * 1023)))) << 1;
}

export class LocalParticleCanvas {
    constructor(canvas, { external = false, ...settings } = {}) {
        if (!(canvas instanceof HTMLCanvasElement)) throw new TypeError("A local Canvas is required.");
        this.canvas = canvas; this.ctx = canvas.getContext("2d"); this.external = external;
        this.settings = this.validate({ ...localParticleSettings, ...settings });
        this.particles = []; this.moving = new Set(); this.visible = true; this.intersecting = true;
        this.morphPresets = createMorphPresets(); this.morphSettings = this.morphPresets[defaultMorphMode];
        this.choreography = new MorphChoreography(this);
        this.width = this.height = 0; this.pointer = { x: 0, y: 0, active: false }; this.dirty = true;
        // Minimal visual-timeline adapter; no desktop shape/ownership subsystem.
        const self = this;
        this.visuals = new ParticleVisuals({ get particles() { return self.particles; }, particleOwners: unowned, getShapeParticles: () => [] });
        this.motion = this.visuals.motion;
        this.onMotion = () => { this.pointer.active = false; this.pointerDirty = true; this.invalidate(); };
        this.motion.addEventListener("change", this.onMotion);
        this.onPointer = event => {
            if (!this.settings.interactive || this.motion.matches) return;
            this.screenToLocal(event.clientX, event.clientY, this.pointer);
            this.pointer.active = this.pointer.x >= 0 && this.pointer.x <= this.width && this.pointer.y >= 0 && this.pointer.y <= this.height;
            this.pointerDirty = true; this.invalidate();
        };
        this.onLeave = () => { this.pointer.active = false; this.pointerDirty = true; this.invalidate(); };
        canvas.addEventListener("pointermove", this.onPointer);
        canvas.addEventListener("pointerleave", this.onLeave); canvas.addEventListener("pointercancel", this.onLeave);
        this.resizeObserver = new ResizeObserver(entries => {
            const { width, height } = entries[0].contentRect;
            this.pendingSize = { width, height }; this.invalidate();
        }); this.resizeObserver.observe(canvas);
        this.intersectionObserver = new IntersectionObserver(entries => {
            this.intersecting = entries[0].isIntersecting; this.invalidate();
        }); this.intersectionObserver.observe(canvas);
        this.resize(canvas.clientWidth, canvas.clientHeight); this.grow(); this.buildGlow();
        if (!external) localParticleScheduler.add(this);
    }

    validate(s) {
        for (const key of ["baseColor", "accentColor", "background"]) {
            if (key === "background" && s[key] === null) continue;
            const rgb = parseVisualColor(s[key]);
            if (Array.isArray(s[key])) s[key] = `rgb(${rgb.join(", ")})`;
        }
        const ranges = { count: [8, 8000], density: [0.01, 1], radius: [0.2, 8], opacity: [0, 1], brightness: [0, 4],
            glowIntensity: [0, 1], glowRadius: [0, 32], stiffness: [1, 600], damping: [1, 80], duration: [0, 5], padding: [0, 200],
            pointerRadius: [1, 200], pointerStrength: [0, 40] };
        for (const [key, [min, max]] of Object.entries(ranges)) if (!Number.isFinite(s[key]) || s[key] < min || s[key] > max) throw new RangeError(`Invalid local particle ${key}.`);
        if (!Number.isInteger(s.count) || typeof s.grid !== "boolean" || typeof s.interactive !== "boolean") throw new TypeError("Invalid local particle settings.");
        return s;
    }

    get needsFrame() { return !this.disposed && this.visible && this.intersecting && (this.dirty || this.choreography.transition || this.moving.size > 0 || this.visuals.active.size > 0 || this.pendingSize && !this.layoutPaused); }
    invalidate() { if (this.disposed) return; this.dirty = true; if (!this.external) localParticleScheduler.wake(); }
    grow() {
        if (this.particles.length >= this.settings.count) return;
        this.visuals.batch(() => {
            while (this.particles.length < this.settings.count) {
                const i = this.particles.length;
                const p = new Particle(((i * 0.61803398875) % 1) * this.width, ((i * 0.41421356237) % 1) * this.height, this.settings.radius, this.settings.baseColor);
                p.active = false; this.particles.push(p);
                p.localRGB = parseVisualColor(p.color);
                // Extend membership without clearing existing timelines. Batch
                // newborn fades so growth during a morph stays linear in size.
                this.visuals.members.add(p);
                this.visuals.animate(p, { opacity: 0 }, { duration: 0 });
            }
        });
    }

    configure(patch) {
        if (this.disposed) return;
        const previous = this.settings, next = this.validate({ ...previous, ...patch }); this.settings = next;
        this.grow();
        if (next.accentColor !== previous.accentColor) this.buildGlow();
        if ((next.count !== previous.count || next.density !== previous.density) && this.shape) this.form(this.shape);
        else {
            if (["baseColor", "accentColor", "radius", "brightness", "opacity"].some(key => next[key] !== previous[key])) {
                this.visuals.batch(() => { for (const p of this.particles) if (p.active) this.appearance(p); });
            }
            if (next.padding !== previous.padding) this.retarget();
        }
        this.pointerDirty = true; this.invalidate();
    }
    setAccent(color) { this.configure({ accentColor: color }); }
    setGlow(intensity, radius = this.settings.glowRadius) { this.configure({ glowIntensity: intensity, glowRadius: radius }); }
    animate(properties, options = {}) { if (!this.disposed) { this.visuals.animate(this.particles.filter(p => p.active), properties, options); this.invalidate(); } }
    pulse(properties = { brightness: 1.8, radius: 1.8 }, options = {}) { if (!this.disposed) { this.visuals.pulse(this.particles.filter(p => p.active), properties, options); this.invalidate(); } }

    form(shape) {
        if (this.disposed) return false;
        validateShape(shape); this.choreography.cancel(); this.loadController?.abort(); this.loadController = null;
        this.shape = { aspect: shape.aspect, points: shape.points.map(p => ({ ...p })) }; this.dispersed = false;
        const count = Math.min(this.shape.points.length, Math.floor(this.settings.count * this.settings.density));
        const candidates = this.particles.slice(0, this.settings.count).sort((a, b) => Number(b.active) - Number(a.active)).slice(0, count);
        candidates.sort((a, b) => morton(a.x / Math.max(1, this.width), a.y / Math.max(1, this.height)) - morton(b.x / Math.max(1, this.width), b.y / Math.max(1, this.height)));
        const targets = Array.from({ length: count }, (_, i) => this.shape.points[Math.floor(i * this.shape.points.length / count)]);
        targets.sort((a, b) => morton(a.x, a.y) - morton(b.x, b.y));
        for (const p of this.particles) p.active = false;
        const fit = this.fit();
        this.visuals.batch(() => {
            for (let i = 0; i < count; i++) {
                const p = candidates[i]; p.active = true; p.slot = targets[i]; p.accent = i % 5 === 0;
                this.place(p, fit); this.appearance(p);
            }
            for (const p of this.particles) if (!p.active) this.visuals.animate(p, { opacity: 0 }, { duration: this.settings.duration });
        });
        this.pointerDirty = true; this.invalidate(); return true;
    }
    configureMorph(patch) {
        if (this.disposed) return;
        const mode = patch.mode ?? this.morphSettings.mode;
        const next = validateMorphSettings({ ...this.morphPresets[mode], ...patch, mode });
        this.morphPresets[mode] = next; this.morphSettings = next;
        if (patch.flareIntensity !== undefined && this.choreography.transition?.mode === mode) {
            this.choreography.transition.settings.flareIntensity = this.morphSettings.flareIntensity;
            if (this.morphSettings.flareIntensity === 0) {
                this.choreography.flare = 0; this.choreography.transition.initialFlare = 0;
            }
            this.invalidate();
        }
    }
    resetMorphSettings() {
        if (this.disposed) return;
        this.morphPresets = createMorphPresets(); this.morphSettings = this.morphPresets[defaultMorphMode];
    }
    morph(shape, options = {}) {
        if (this.disposed) return false;
        const mode = options.mode ?? this.morphSettings.mode;
        const settings = validateMorphSettings({ ...this.morphPresets[mode], ...options, mode });
        const decorative = settings.mode !== "direct" && this.shape?.points.length && this.width > 0 && this.height > 0 && !this.motion.matches;
        const flare = this.choreography.flare;
        if (!this.form(shape)) return false;
        if (decorative) this.choreography.start(settings, settings.flareIntensity ? flare : 0);
        return true;
    }
    async load(source, options) {
        if (this.disposed) return false;
        this.loadController?.abort(); const controller = new AbortController(); this.loadController = controller;
        const shape = await loadLocalShape(source, options, controller.signal);
        if (this.disposed || controller.signal.aborted || this.loadController !== controller) return false;
        return this.morph(shape);
    }
    fit() {
        const padding = Math.min(this.settings.padding, this.width / 2, this.height / 2);
        const aspect = this.shape?.aspect ?? 1;
        const height = Math.max(0, Math.min(this.height - padding * 2, (this.width - padding * 2) / aspect));
        const width = height * aspect; return { x: (this.width - width) / 2, y: (this.height - height) / 2, width, height };
    }
    place(p, fit) {
        p.anchorX = fit.x + p.slot.x * fit.width; p.anchorY = fit.y + p.slot.y * fit.height;
        p.setTarget(p.anchorX, p.anchorY); this.moving.add(p);
    }
    appearance(p) {
        this.visuals.animate(p, { color: p.accent ? this.settings.accentColor : this.settings.baseColor,
            opacity: this.settings.opacity * (p.slot.opacity ?? 1), brightness: this.settings.brightness * (p.slot.brightness ?? 1), radius: this.settings.radius }, { duration: this.settings.duration });
    }
    retarget() { if (this.dispersed) return; const fit = this.fit(); for (const p of this.particles) if (p.active) this.place(p, fit); }
    disperse() {
        if (this.disposed) return;
        this.choreography.cancel();
        this.dispersed = true; this.pointer.active = false;
        const point = {};
        for (let i = 0; i < this.particles.length; i++) {
            const p = this.particles[i]; if (!p.active) continue;
            annularTarget(i, this.width, this.height, point);
            p.anchorX = point.x; p.anchorY = point.y;
            p.setTarget(p.anchorX, p.anchorY); this.moving.add(p);
        }
        this.invalidate();
    }
    reform() { if (this.shape) this.form(this.shape); }
    reset() { this.choreography.cancel(); this.resetMorphSettings(); this.configure({ ...localParticleSettings }); this.form(proceduralShape("circle")); }

    resize(width, height) {
        if (this.disposed || ![width, height].every(v => Number.isFinite(v) && v >= 0 && v <= 8192)) return;
        const dpr = window.devicePixelRatio || 1;
        if (width === this.width && height === this.height && dpr === this.dpr) return;
        if ((!this.width || !this.height) && width && height) {
            // The first nonzero size of a previously hidden window is its
            // initial presentation, not a resize of an already visible shot.
            for (let i = 0; i < this.particles.length; i++) {
                this.particles[i].x = ((i * 0.61803398875) % 1) * width;
                this.particles[i].y = ((i * 0.41421356237) % 1) * height;
            }
        } else if (width && height && this.width && this.height) {
            // Preserve the bitmap's previous object-fit presentation exactly
            // when committing a new logical size, including fullscreen's final
            // reflow. Uniform scaling preserves aspect and velocity continuity.
            const scale = Math.min(width / this.width, height / this.height);
            const offsetX = (width - this.width * scale) / 2, offsetY = (height - this.height * scale) / 2;
            this.choreography.remap(scale, offsetX, offsetY);
            for (const p of this.particles) {
                p.x = p.x * scale + offsetX; p.y = p.y * scale + offsetY;
                p.velocityX *= scale; p.velocityY *= scale;
                if (this.dispersed && p.active) {
                    p.anchorX = p.anchorX * scale + offsetX; p.anchorY = p.anchorY * scale + offsetY;
                    p.setTarget(p.anchorX, p.anchorY); this.moving.add(p);
                }
            }
        }
        this.width = width; this.height = height; this.dpr = dpr;
        this.canvas.width = Math.max(1, Math.round(width * dpr)); this.canvas.height = Math.max(1, Math.round(height * dpr));
        this.retarget(); this.pointerDirty = true; this.invalidate();
    }
    setVisible(visible) { if (!this.disposed && this.visible !== visible) { this.visible = visible; this.pointer.active = false; this.pointerDirty = true; this.invalidate(); } }
    setLayoutPaused(paused) {
        if (this.disposed || this.layoutPaused === paused) return;
        if (this.layoutPaused && !paused) {
            // Read final logical layout once, rather than committing the last
            // (one frame old) observer record from the camera morph.
            this.pendingSize = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
        }
        this.layoutPaused = paused; this.invalidate();
    }
    screenToLocal(x, y, out = {}) {
        const rect = this.canvas.getBoundingClientRect();
        const scale = Math.min(rect.width / Math.max(1, this.width), rect.height / Math.max(1, this.height));
        out.x = (x - rect.left - (rect.width - this.width * scale) / 2) / (scale || 1);
        out.y = (y - rect.top - (rect.height - this.height * scale) / 2) / (scale || 1); return out;
    }
    update(dt) {
        if (this.disposed || !this.visible || document.hidden) return false;
        if (!Number.isFinite(dt) || dt < 0) return false;
        if (this.pendingSize && !this.layoutPaused) {
            const size = this.pendingSize; this.pendingSize = null;
            if (size.width > 0 && size.height > 0) this.resize(size.width, size.height);
        }
        if (!this.intersecting) return false;
        if (this.dpr !== (window.devicePixelRatio || 1) && !this.layoutPaused) this.resize(this.width, this.height);
        if (!this.needsFrame) return false;
        dt = Math.min(dt, 0.05);
        if (this.pointerDirty) {
            for (const p of this.particles) if (p.active) {
                let x = p.anchorX, y = p.anchorY;
                if (this.pointer.active && this.settings.interactive && !this.motion.matches) {
                    const dx = x - this.pointer.x, dy = y - this.pointer.y, distance = Math.hypot(dx, dy);
                    if (distance < this.settings.pointerRadius) { const force = (1 - distance / this.settings.pointerRadius) * this.settings.pointerStrength;
                        x += dx / (distance || 1) * force; y += dy / (distance || 1) * force; }
                }
                if (p.targetX !== x || p.targetY !== y) { p.setTarget(x, y); this.moving.add(p); }
            }
            this.pointerDirty = false;
        }
        this.visuals.update(dt);
        this.choreography.update(dt);
        for (const p of this.moving) {
            if (this.motion.matches) { p.x = p.targetX; p.y = p.targetY; p.velocityX = p.velocityY = 0; p.state = ParticleState.IDLE; }
            else p.update(dt, this.settings.stiffness, this.settings.damping);
            if (p.state === ParticleState.IDLE || !p.active && !this.visuals.active.has(p)) this.moving.delete(p);
        }
        this.dirty = true; return true;
    }
    buildGlow() {
        this.glow ??= document.createElement("canvas"); this.glow.width = this.glow.height = 64;
        const ctx = this.glow.getContext("2d"), [r, g, b] = parseVisualColor(this.settings.accentColor);
        const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        gradient.addColorStop(0, `rgba(${r},${g},${b},0.45)`); gradient.addColorStop(0.3, `rgba(${r},${g},${b},0.15)`); gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
    }
    render() {
        if (this.disposed || !this.visible || !this.intersecting || document.hidden || !this.dirty) return false;
        const ctx = this.ctx, s = this.settings;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); ctx.clearRect(0, 0, this.width, this.height);
        if (s.background !== null) { ctx.fillStyle = s.background; ctx.fillRect(0, 0, this.width, this.height); }
        if (s.grid) { ctx.fillStyle = s.baseColor; ctx.globalAlpha = 0.12; for (let y = 10; y < this.height; y += 20) for (let x = 10; x < this.width; x += 20) ctx.fillRect(x, y, 1, 1); }
        for (const p of this.particles) {
            const v = p.visual, opacity = v?.opacity ?? p.opacity; if (opacity < 0.001) continue;
            const radius = v?.radius ?? p.radius;
            const flare = p.accent ? this.choreography.flare : 0;
            if (s.glowIntensity && s.glowRadius) { const glow = s.glowRadius + radius; ctx.globalAlpha = opacity * Math.min(1, s.glowIntensity * (1 + flare * 1.5)); ctx.drawImage(this.glow, p.x - glow, p.y - glow, glow * 2, glow * 2); }
            let color = v?.color ?? p.color;
            if (flare) {
                const r = Math.min(255, Math.round((v?.red ?? p.localRGB[0]) * (1 + flare)));
                const g = Math.min(255, Math.round((v?.green ?? p.localRGB[1]) * (1 + flare)));
                const b = Math.min(255, Math.round((v?.blue ?? p.localRGB[2]) * (1 + flare)));
                if (!p.flareColor || p.flareRed !== r || p.flareGreen !== g || p.flareBlue !== b) {
                    p.flareRed = r; p.flareGreen = g; p.flareBlue = b; p.flareColor = `rgb(${r}, ${g}, ${b})`;
                }
                color = p.flareColor;
            }
            ctx.globalAlpha = opacity; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1; this.dirty = false; return true;
    }
    dispose() {
        if (this.disposed) return;
        this.choreography.cancel();
        this.disposed = true; this.loadController?.abort(); localParticleScheduler.remove(this);
        this.resizeObserver.disconnect(); this.intersectionObserver.disconnect(); this.motion.removeEventListener("change", this.onMotion);
        this.canvas.removeEventListener("pointermove", this.onPointer); this.canvas.removeEventListener("pointerleave", this.onLeave); this.canvas.removeEventListener("pointercancel", this.onLeave);
        this.visuals.clear(); this.moving.clear(); this.particles.length = 0;
        this.visuals.members.clear(); this.loadController = null;
        this.canvas.width = this.canvas.height = 0; this.glow.width = this.glow.height = 0; this.shape = null; this.pendingSize = null;
    }
}
