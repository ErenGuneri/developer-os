import { createRectangleTargets } from "../engine/DotMatrixPerimeter.js";

export const launcherOutlineSettings = {
    spacing: 12,
    maxSpacing: 24,
    inset: 2,
    activeBrightness: 232,
    hoverBrightness: 205,
    inactiveBrightness: 135,
    fadeSeconds: 0.18,
    poolFraction: 0.12,
    windowReserve: 120
};

// Presentation/input stays outside the simulation. Null contexts render these
// shapes on the shared desktop canvas, behind the accessible HTML buttons.
export class LauncherOutlines {
    constructor(engine, launcher, layers) {
        this.engine = engine;
        this.launcher = launcher;
        this.layers = layers;
        this.entries = [];
        this.dirty = true;
        this.pool = null;
        this.observer = new ResizeObserver(() => { this.dirty = true; });
        this.observer.observe(launcher);
        launcher.addEventListener("scroll", () => { this.dirty = true; });
        window.addEventListener("resize", () => { this.dirty = true; });
    }

    register(button, id) {
        const brightness = launcherOutlineSettings.inactiveBrightness;
        const layer = { context: null, color: `rgb(${brightness}, ${brightness}, ${brightness})` };
        const entry = { button, id, layer, hovered: false, brightness, key: null, rect: null };
        this.entries.push(entry);
        this.layers.set(id, layer);
        this.observer.observe(button);
        button.addEventListener("pointerenter", (event) => {
            if (event.pointerType !== "touch") entry.hovered = true;
        });
        button.addEventListener("pointerleave", () => { entry.hovered = false; });
        button.addEventListener("pointercancel", () => { entry.hovered = false; });
        window.addEventListener("blur", () => { entry.hovered = false; });
    }

    measure() {
        const origin = this.engine.canvas.getBoundingClientRect();
        const clip = this.launcher.getBoundingClientRect();
        for (const entry of this.entries) {
            const rect = entry.button.getBoundingClientRect();
            entry.rect = rect.top >= clip.top && rect.bottom <= clip.bottom &&
                rect.left >= clip.left && rect.right <= clip.right
                ? { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height }
                : null;
            entry.screenRect = entry.rect ? { ...entry.rect } : null;
            if (entry.rect && this.engine.camera && !this.engine.camera.isIdentity) {
                const camera = this.engine.camera;
                const point = camera.screenToWorld(entry.rect.x, entry.rect.y);
                entry.rect.x = point.x; entry.rect.y = point.y;
                entry.rect.width /= camera.zoom; entry.rect.height /= camera.zoom;
            }
            entry.key = null;
        }
        this.dirty = false;
    }

    yieldForWindow(windowId, count) {
        // Decorations yield only on actual shortage. Keep retained rectangles
        // untouched during ordinary open/resize operations with enough free dots.
        if (this.engine.getAvailableParticleCount(windowId) >= count) return;
        for (const entry of [...this.entries].sort((a, b) => a.brightness - b.brightness)) {
            if (this.engine.getAvailableParticleCount(windowId) >= count) break;
            const shape = this.engine.shapes.get(entry.id);
            if (!shape) continue;
            this.engine.releaseShape(entry.id);
            for (const particle of shape.returning.keys()) {
                if (this.engine.particleOwners.get(particle) === shape) this.engine.particleOwners.delete(particle);
            }
            this.engine.shapes.delete(entry.id);
            this.engine.particleAvailabilityVersion++;
            entry.key = null;
            entry.button.dataset.outlined = "false";
        }
    }

    update(deltaTime) {
        if (this.suspended) return;
        const engine = this.engine;
        const settings = launcherOutlineSettings;
        const camera = engine.camera;
        const cameraChanged = camera && this.cameraVersion !== camera.version;
        if (this.pool !== engine.particles) {
            this.pool = engine.particles;
            this.dirty = true;
        }
        if (this.dirty) this.measure();
        if (cameraChanged) {
            this.cameraVersion = camera.version;
            for (const entry of this.entries) {
                if (!entry.screenRect) continue;
                const screen = entry.screenRect;
                camera.screenToWorld(screen.x, screen.y, entry.rect);
                entry.rect.width = screen.width / camera.zoom;
                entry.rect.height = screen.height / camera.zoom;
                entry.key = null;
            }
        }

        for (const entry of this.entries) {
            const { button, id, rect } = entry;
            const state = button.dataset.windowState;
            const interactive = entry.hovered || button.matches(":focus-visible");
            const wanted = rect && (state === "open" || state === "minimized" || interactive);
            const brightness = button.dataset.active === "true" ? settings.activeBrightness
                : interactive ? settings.hoverBrightness : settings.inactiveBrightness;
            entry.brightness += Math.sign(brightness - entry.brightness) * Math.min(
                Math.abs(brightness - entry.brightness), deltaTime * 255 / settings.fadeSeconds);
            const channel = Math.round(entry.brightness);
            entry.layer.color = `rgb(${channel}, ${channel}, ${channel})`;

            if (!wanted) {
                engine.releaseShape(id);
                entry.key = null;
                button.dataset.outlined = "false";
                continue;
            }
            // Failed requests retry only when ownership changes. Unchanged active
            // outlines never reassign particles, even while their springs settle.
            const key = `${rect.x},${rect.y},${rect.width},${rect.height}`;
            if (entry.key === key || entry.key === `${key}:${engine.particleAvailabilityVersion}`) continue;
            let owned = 0;
            for (const item of this.entries) {
                if (item.id === id) continue;
                const shape = engine.shapes.get(item.id);
                if (shape) owned += (shape.active ? shape.members.length : 0) + shape.returning.size;
            }
            const budget = Math.min(
                Math.floor(engine.particles.length * settings.poolFraction) - owned,
                engine.getAvailableParticleCount(id) - settings.windowReserve
            );
            let formed = false;
            for (let spacing = settings.spacing; spacing <= settings.maxSpacing; spacing += 2) {
                const width = rect.width - settings.inset * 2;
                const height = rect.height - settings.inset * 2;
                const columns = Math.floor(width / spacing);
                const rows = Math.floor(height / spacing);
                if (columns < 1 || rows < 1 || 2 * (columns + rows) > budget) continue;
                const targets = createRectangleTargets(
                    rect.x + (rect.width - columns * spacing) / 2,
                    rect.y + (rect.height - rows * spacing) / 2, columns, rows, spacing);
                formed = engine.formShape(id, targets, { dissolve: true });
                if (formed) break;
            }
            if (!formed) engine.releaseShape(id);
            button.dataset.outlined = String(formed);
            entry.key = formed ? key : `${key}:${engine.particleAvailabilityVersion}`;
        }
    }
}
