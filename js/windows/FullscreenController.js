import { visualEasings } from "../engine/ParticleVisuals.js";

export const fullscreenSettings = {
    duration: 0.7,
    easing: "smooth",
    layoutStart: 0.35,
    fadeEnd: 0.65,
    borderInset: 2
};

const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// Camera coordinates remain simulation world coordinates. Only the selected
// panel's temporary presentation and its existing border targets are morphed.
export class FullscreenController {
    constructor({ engine, camera, manager, launcher, branding, connections, outlines, setPointerEnabled, settings = {} }) {
        Object.assign(this, { engine, camera, manager, launcher, branding, connections, outlines, setPointerEnabled });
        this.settings = { ...fullscreenSettings, ...settings };
        this.entry = null;
        this.progress = 0;
        this.target = 0;
        this.timeline = null;
        this.frameRect = {};
        this.worldRect = {};
        this.startPoint = {};
        this.originalStyles = [launcher.style.opacity, branding.style.opacity, connections.canvas.style.opacity];
        this.brandOpacity = Number(getComputedStyle(branding).opacity);
        manager.fullscreen = this;
        this.onKey = event => {
            if (event.key === "Escape" && this.entry) { event.preventDefault(); this.restore(); }
        };
        launcher.ownerDocument.addEventListener("keydown", this.onKey);
    }

    toggle(entry) {
        if (!entry.preview.isOpen) return;
        if (this.entry && this.entry !== entry) return; // One presentation at a time.
        if (this.entry) { this.target ? this.restore() : this.enter(entry); return; }
        this.enter(entry);
    }

    enter(entry, immediate = false) {
        if (this.entry && this.entry !== entry) return false;
        if (!entry.preview.isOpen || !entry.preview.geometry) return false;
        if (!this.entry) {
            this.entry = entry;
            const preview = entry.preview;
            preview.endGesture();
            // Keep the chosen recruitment preference, but stabilize border
            // membership for the duration of the presentation.
            this.engine.setShapeRecruitment(preview.panel.id, "persistent");
            const g = preview.geometry;
            this.original = { ...g };
            this.slots = this.engine.getShapeParticles(preview.panel.id).map(p => ({
                particle: p, u: (p.targetX - g.x) / (g.columns * g.spacing),
                v: (p.targetY - g.y) / (g.rows * g.spacing)
            }));
            this.savedFocus = entry.preview.panel.ownerDocument.activeElement;
            this.scrollPositions = [preview.panel, ...preview.panel.querySelectorAll("*")]
                .filter(node => node.scrollTop || node.scrollLeft || node.scrollHeight > node.clientHeight)
                .map(node => ({ node, top: node.scrollTop, left: node.scrollLeft }));
            preview.presentationMaximized = true;
            this.connections.suspended = true;
            this.outlines.suspended = true;
            this.launcher.inert = true;
            this.setPointerEnabled(false);
            this.manager.focus(entry);
        }
        this.target = 1;
        const g = this.original;
        const width = g.columns * g.spacing, height = g.rows * g.spacing;
        const duration = immediate ? 0 : this.settings.duration;
        this.camera.animateTo({ x: g.x + width / 2, y: g.y + height / 2,
            zoom: Math.min(this.engine.width / width, this.engine.height / height) }, { duration, easing: this.settings.easing });
        this.begin(1, duration);
        this.manager.syncControls(entry);
        this.update(0);
        return true;
    }

    restore() {
        if (!this.entry) return;
        this.target = 0;
        this.camera.reset({ duration: this.settings.duration, easing: this.settings.easing });
        this.begin(0, this.settings.duration);
        this.manager.syncControls(this.entry);
        this.update(0);
    }

    begin(to, duration) {
        this.timeline = { from: this.progress, to, elapsed: 0, duration,
            easing: visualEasings[this.settings.easing] ?? visualEasings.smooth };
    }

    update(deltaTime) {
        if (!this.entry) return;
        const t = this.timeline;
        if (t) {
            t.elapsed += Math.max(0, deltaTime);
            const done = this.camera.reducedMotion() || t.duration === 0 || t.elapsed >= t.duration;
            this.progress = done ? t.to : t.from + (t.to - t.from) * t.easing(t.elapsed / t.duration);
            if (done) this.timeline = null;
        }
        if (!this.progress && !this.target) { this.finishRestore(); return; }
        const entry = this.entry, preview = entry.preview, g = this.original;
        const shape = this.engine.shapes.get(preview.panel.id);
        if (shape?.recruitment || shape?.realTimeRecruitment) this.engine.setShapeRecruitment(preview.panel.id, "persistent");
        const camera = this.camera;
        const width = g.columns * g.spacing, height = g.rows * g.spacing;
        const point = camera.worldToScreen(g.x, g.y, this.startPoint);
        const morph = smooth((this.progress - this.settings.layoutStart) / (1 - this.settings.layoutStart));
        const rect = this.frameRect;
        rect.x = point.x * (1 - morph);
        rect.y = point.y * (1 - morph);
        rect.width = width * camera.zoom * (1 - morph) + this.engine.width * morph;
        rect.height = height * camera.zoom * (1 - morph) + this.engine.height * morph;
        // Uniform scale tends continuously to 1 while layout reflows to the
        // viewport. At the endpoint text is normally sized HTML, not a bitmap.
        const scale = camera.zoom * (1 - morph) + morph;
        const panel = preview.panel;
        panel.style.transformOrigin = "0 0";
        panel.style.transform = `matrix(${scale}, 0, 0, ${scale}, ${rect.x}, ${rect.y})`;
        panel.style.width = `${rect.width / scale}px`;
        panel.style.height = `${rect.height / scale}px`;
        panel.dataset.fullscreen = this.progress === 1 ? "full" : this.target ? "entering" : "restoring";

        // Target only existing members; no release, recruitment or slot changes.
        const inset = this.settings.borderInset * morph;
        const world = camera.screenToWorld(rect.x + inset, rect.y + inset, this.worldRect);
        const worldWidth = Math.max(0, rect.width - 2 * inset) / camera.zoom;
        const worldHeight = Math.max(0, rect.height - 2 * inset) / camera.zoom;
        for (const { particle, u, v } of this.slots) {
            const x = world.x + worldWidth * u, y = world.y + worldHeight * v;
            if (particle.targetX !== x || particle.targetY !== y) particle.setTarget(x, y);
        }
        this.applyFade(1 - smooth(this.progress / this.settings.fadeEnd));
        for (const other of this.manager.stack) {
            other.preview.panel.inert = other !== entry || !other.preview.isOpen || other.preview.opacity === 0;
        }
        // If a previously focused element was in a hidden window/launcher,
        // move keyboard focus into the selected application without DOM changes.
        const active = panel.ownerDocument.activeElement;
        if (!panel.contains(active)) panel.focus({ preventScroll: true });
    }

    applyFade(opacity) {
        this.launcher.style.opacity = String(opacity);
        this.branding.style.opacity = String(opacity * this.brandOpacity);
        this.connections.canvas.style.opacity = String(opacity);
        for (const entry of this.manager.stack) entry.wrapper.style.opacity = entry === this.entry ? "" : String(opacity);
        for (const [id, layer] of this.manager.shapeLayers) {
            if (id.startsWith("launcher-") || id.startsWith("connection-")) layer.opacity = opacity;
        }
    }

    finishRestore() {
        const entry = this.entry;
        if (!entry) return;
        this.camera.reset({ duration: 0 });
        const preview = entry.preview;
        preview.presentationMaximized = false;
        delete preview.panel.dataset.fullscreen;
        preview.applySize();
        for (const { node, top, left } of this.scrollPositions) { node.scrollTop = top; node.scrollLeft = left; }
        const g = this.original;
        for (const { particle, u, v } of this.slots) {
            particle.setTarget(g.x + g.columns * g.spacing * u, g.y + g.rows * g.spacing * v);
        }
        this.engine.setShapeRecruitment(preview.panel.id, preview.recruitmentMode);
        for (const other of this.manager.stack) {
            other.wrapper.style.opacity = "";
            other.preview.panel.inert = !other.preview.isOpen || other.preview.opacity === 0;
            if (other.preview.geometry) other.preview.applyPosition();
        }
        [this.launcher.style.opacity, this.branding.style.opacity, this.connections.canvas.style.opacity] = this.originalStyles;
        this.launcher.inert = false;
        for (const [id, layer] of this.manager.shapeLayers) {
            if (id.startsWith("launcher-") || id.startsWith("connection-")) delete layer.opacity;
        }
        this.connections.suspended = false;
        this.connections.dirty = true;
        this.outlines.suspended = false;
        this.outlines.dirty = true;
        this.setPointerEnabled(true);
        this.entry = null; this.progress = 0; this.target = 0; this.timeline = null;
        this.manager.syncControls(entry);
        if (this.savedFocus?.isConnected && preview.panel.contains(this.savedFocus)) this.savedFocus.focus({ preventScroll: true });
        this.slots = null; this.original = null; this.scrollPositions = null; this.savedFocus = null;
    }

    onHide(entry) {
        if (this.entry === entry) this.finishRestore();
    }

    beforeResize() {
        this.resizeEntry = this.target ? this.entry : null;
        this.resizeOpacity = this.entry?.preview.opacity ?? 0;
        if (this.entry) this.finishRestore();
    }

    afterResize() {
        const entry = this.resizeEntry;
        this.resizeEntry = null;
        if (entry?.preview.isOpen) {
            entry.preview.opacity = Math.max(entry.preview.opacity, this.resizeOpacity);
            entry.preview.panel.style.opacity = String(entry.preview.opacity);
            entry.preview.panel.inert = entry.preview.opacity === 0;
            this.enter(entry, true);
        }
    }

    destroy() {
        if (this.entry) this.finishRestore();
        this.launcher.ownerDocument.removeEventListener("keydown", this.onKey);
        this.manager.fullscreen = null;
    }
}
