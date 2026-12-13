import { createConnectionRoute } from "../desktop/ConnectionLines.js";
import { sampleConnection } from "../desktop/ConnectionParticles.js";

export const fullscreenSettings = {
    duration: 0.7,
    acceleration: 0.15,
    deceleration: 0.15,
    fadeStart: 0.65,
    fadeEnd: 1,
    borderInset: 2
};

const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// Integral of a raised-cosine velocity ramp: smooth start/stop, constant
// middle velocity, continuous velocity and acceleration at both joins.
// Fullscreen-only: global camera and particle easing defaults stay untouched.
export function createFullscreenEasing(acceleration = 0.15, deceleration = 0.15) {
    if (![acceleration, deceleration].every(v => Number.isFinite(v) && v >= 0) || acceleration + deceleration >= 1) {
        throw new RangeError("Fullscreen acceleration/deceleration must leave a constant-speed middle phase.");
    }
    const area = 1 - (acceleration + deceleration) / 2;
    return t => {
        if (t <= 0) return 0;
        if (t >= 1) return 1;
        if (t < acceleration) {
            return (t / 2 - acceleration * Math.sin(Math.PI * t / acceleration) / (2 * Math.PI)) / area;
        }
        if (t <= 1 - deceleration) return (t - acceleration / 2) / area;
        const u = (t - 1 + deceleration) / deceleration;
        return (1 - deceleration - acceleration / 2 + deceleration * (u / 2 + Math.sin(Math.PI * u) / (2 * Math.PI))) / area;
    };
}

// Camera coordinates remain simulation world coordinates. Only the selected
// panel's temporary presentation and render-only border geometry are morphed.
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
            this.windowPresentations = new Map();
            for (const item of this.manager.stack) {
                if (item.preview.isOpen) this.windowPresentations.set(item, this.captureWindow(item));
            }
            this.connectionPresentations = new Map();
            for (const connection of this.connections.entries ?? []) {
                if (connection.windowEntry !== entry || !connection.route) continue;
                const particles = this.engine.getShapeParticles(connection.id);
                const positions = particles.map(() => ({ x: 0, y: 0 }));
                const layer = this.manager.shapeLayers.get(connection.id);
                this.connectionPresentations.set(connection, { particles, positions, layer, previous: layer?.renderPositions });
                if (layer) layer.renderPositions = new Map(particles.map((p, i) => [p, positions[i]]));
            }
            this.connections.renderRoutes = new Map();
            const origin = this.engine.canvas.getBoundingClientRect();
            this.desktopLayers = [this.launcher, this.branding].map(element => {
                const rect = element.getBoundingClientRect();
                return { element, x: rect.left - origin.left, y: rect.top - origin.top,
                    transform: element.style.transform, transformOrigin: element.style.transformOrigin };
            });
            const g = preview.geometry;
            this.original = { ...g };
            this.slots = this.windowPresentations.get(entry).slots;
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
        const easing = createFullscreenEasing(this.settings.acceleration, this.settings.deceleration);
        this.camera.animateTo({ x: g.x + width / 2, y: g.y + height / 2,
            zoom: Math.min(this.engine.width / width, this.engine.height / height) }, { duration, easing });
        this.begin(1, duration, easing);
        this.manager.syncControls(entry);
        this.update(0);
        return true;
    }

    restore() {
        if (!this.entry) return;
        this.target = 0;
        const easing = createFullscreenEasing(this.settings.acceleration, this.settings.deceleration);
        this.camera.reset({ duration: this.settings.duration, easing });
        this.begin(0, this.settings.duration, easing);
        this.manager.syncControls(this.entry);
        this.update(0);
    }

    begin(to, duration, easing) {
        this.timeline = { from: this.progress, to, elapsed: 0, duration, easing };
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
        const camera = this.camera;
        const width = g.columns * g.spacing, height = g.rows * g.spacing;
        const point = camera.worldToScreen(g.x, g.y, this.startPoint);
        const morph = this.progress;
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

        // Presentation positions belong to the renderer, never to the simulation.
        const inset = this.settings.borderInset * morph;
        const world = camera.screenToWorld(rect.x + inset, rect.y + inset, this.worldRect);
        const worldWidth = Math.max(0, rect.width - 2 * inset) / camera.zoom;
        const worldHeight = Math.max(0, rect.height - 2 * inset) / camera.zoom;
        for (const { position, u, v } of this.slots) {
            position.x = world.x + worldWidth * u;
            position.y = world.y + worldHeight * v;
        }
        for (const layer of this.desktopLayers) {
            layer.element.style.transformOrigin = "0 0";
            layer.element.style.transform = `matrix(${camera.zoom}, 0, 0, ${camera.zoom}, ${camera.offsetX + (camera.zoom - 1) * layer.x}, ${camera.offsetY + (camera.zoom - 1) * layer.y})`;
        }
        for (const [connection, presentation] of this.connectionPresentations) {
            const endX = world.x, endY = world.y + worldHeight / 2;
            const { style, horizontalLead } = this.connections.settings;
            if (presentation.endX === endX && presentation.endY === endY && presentation.style === style &&
                presentation.lead === horizontalLead && presentation.progress === connection.progress) continue;
            const route = createConnectionRoute(connection.sx, connection.sy, endX, endY, style, horizontalLead);
            this.connections.renderRoutes.set(connection.id, route);
            sampleConnection(route, presentation.particles.length, connection.progress, presentation.positions);
            this.connections.paintDirty = true;
            presentation.endX = endX; presentation.endY = endY; presentation.style = style;
            presentation.lead = horizontalLead; presentation.progress = connection.progress;
        }
        this.applyFade(1 - smooth((this.progress - this.settings.fadeStart) / (this.settings.fadeEnd - this.settings.fadeStart)));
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

    captureWindow(entry) {
        const g = entry.preview.geometry;
        const shape = this.engine.shapes.get(entry.preview.panel.id);
        const layer = entry.layer;
        const previous = layer.renderPositions;
        const paused = shape?.recruitmentPaused;
        if (shape) shape.recruitmentPaused = true;
        const positions = new Map();
        const slots = this.engine.getShapeParticles(entry.preview.panel.id).map(particle => {
            const position = { x: particle.targetX, y: particle.targetY };
            positions.set(particle, position);
            return { particle, position, u: (particle.targetX - g.x) / (g.columns * g.spacing),
                v: (particle.targetY - g.y) / (g.rows * g.spacing) };
        });
        layer.renderPositions = positions;
        return { slots, layer, previous, shape, paused };
    }

    releaseWindow(entry) {
        const presentation = this.windowPresentations?.get(entry);
        if (!presentation) return;
        const { layer, previous, shape, paused } = presentation;
        if (previous) layer.renderPositions = previous;
        else delete layer.renderPositions;
        if (shape) {
            if (paused === undefined) delete shape.recruitmentPaused;
            else shape.recruitmentPaused = paused;
        }
        this.windowPresentations.delete(entry);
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
        for (const item of this.windowPresentations.keys()) this.releaseWindow(item);
        for (const presentation of this.connectionPresentations.values()) {
            if (!presentation.layer) continue;
            if (presentation.previous) presentation.layer.renderPositions = presentation.previous;
            else delete presentation.layer.renderPositions;
        }
        this.connections.renderRoutes = null;
        this.connections.paintDirty = true;
        for (const { element, transform, transformOrigin } of this.desktopLayers) {
            element.style.transform = transform;
            element.style.transformOrigin = transformOrigin;
        }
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
        this.windowPresentations = null; this.connectionPresentations = null; this.desktopLayers = null;
    }

    onHide(entry) {
        if (this.entry === entry) this.finishRestore();
        else this.releaseWindow(entry);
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
