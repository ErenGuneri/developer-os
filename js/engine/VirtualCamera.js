import { visualEasings } from "./ParticleVisuals.js";

export const cameraSettings = {
    minZoom: 0.02,
    maxZoom: 1000000,
    duration: 0.8,
    easing: "smooth"
};

// Position is the world point under the normalized screen focal point.
// screen = (world - position) * zoom + focal * viewport. No simulation writes.
export class VirtualCamera {
    constructor({ width = 0, height = 0, reducedMotion = () => false, ...settings } = {}) {
        this.settings = { ...cameraSettings, ...settings };
        if (!Number.isFinite(this.settings.minZoom) || !Number.isFinite(this.settings.maxZoom) ||
            this.settings.minZoom <= 0 || this.settings.minZoom > 1 || this.settings.maxZoom < 1) throw new RangeError("Zoom limits must include identity zoom 1.");
        this.reducedMotion = reducedMotion;
        this.width = 0; this.height = 0;
        this.focalX = 0.5; this.focalY = 0.5;
        this.x = 0; this.y = 0; this.zoom = 1;
        this.version = 0;
        this.transition = null;
        this.setViewport(width, height);
        this.reset({ duration: 0 });
    }

    get isIdentity() {
        return this.zoom === 1 && this.x === this.focalX * this.width && this.y === this.focalY * this.height;
    }

    get offsetX() { return this.focalX * this.width - this.x * this.zoom; }
    get offsetY() { return this.focalY * this.height - this.y * this.zoom; }

    setViewport(width, height) {
        if (![width, height].every(v => Number.isFinite(v) && v >= 0 && v <= 1000000)) throw new RangeError("Invalid camera viewport.");
        const identity = this.isIdentity;
        this.width = width; this.height = height;
        // Cancel stale framing targets on resize. Preserve the viewed world point
        // unless at identity; workspace previews explicitly reset after resizing.
        this.transition = null;
        if (identity) { this.x = this.focalX * width; this.y = this.focalY * height; }
        this.version++;
    }

    setFocalPoint(x, y) {
        if (![x, y].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw new RangeError("Focal point uses normalized 0–1 coordinates.");
        this.x += (x - this.focalX) * this.width / this.zoom;
        this.y += (y - this.focalY) * this.height / this.zoom;
        this.focalX = x; this.focalY = y;
        this.transition = null;
        this.version++;
    }

    worldToScreen(x, y, out = {}) {
        out.x = (x - this.x) * this.zoom + this.focalX * this.width;
        out.y = (y - this.y) * this.zoom + this.focalY * this.height;
        return out;
    }

    screenToWorld(x, y, out = {}) {
        out.x = (x - this.focalX * this.width) / this.zoom + this.x;
        out.y = (y - this.focalY * this.height) / this.zoom + this.y;
        return out;
    }

    animateTo(state, options = {}) {
        const x = state.x ?? this.x, y = state.y ?? this.y;
        const zoom = state.zoom ?? this.zoom;
        const duration = options.duration ?? this.settings.duration;
        const easing = typeof options.easing === "function" ? options.easing : visualEasings[options.easing ?? this.settings.easing];
        if (![x, y, zoom, duration].every(Number.isFinite) || Math.abs(x) > 1e9 || Math.abs(y) > 1e9 || zoom <= 0 || duration < 0 || !easing) throw new RangeError("Invalid camera transition.");
        const targetZoom = Math.max(this.settings.minZoom, Math.min(this.settings.maxZoom, zoom));
        this.transition = { fromX: this.x, fromY: this.y, logFrom: Math.log(this.zoom), x, y, zoom: targetZoom,
            logTo: Math.log(targetZoom), elapsed: 0, duration, easing };
        this.update(0);
    }

    reset(options) {
        this.animateTo({ x: this.focalX * this.width, y: this.focalY * this.height, zoom: 1 }, options);
    }

    zoomAt(screenX, screenY, zoom, options) {
        if (!this.width || !this.height) return;
        this.setFocalPoint(screenX / this.width, screenY / this.height);
        this.animateTo({ zoom }, options);
    }

    frame(rect, { padding = 24, area = { x: 0, y: 0, width: this.width, height: this.height }, ...options } = {}) {
        if (![rect.x, rect.y, rect.width, rect.height, padding, area.x, area.y, area.width, area.height].every(Number.isFinite) ||
            rect.width <= 0 || rect.height <= 0 || padding < 0 || area.width <= padding * 2 || area.height <= padding * 2) return false;
        const zoom = Math.max(this.settings.minZoom, Math.min(this.settings.maxZoom,
            (area.width - padding * 2) / rect.width, (area.height - padding * 2) / rect.height));
        this.animateTo({
            x: rect.x + rect.width / 2 - (area.x + area.width / 2 - this.focalX * this.width) / zoom,
            y: rect.y + rect.height / 2 - (area.y + area.height / 2 - this.focalY * this.height) / zoom,
            zoom
        }, options);
        return true;
    }

    coverParticle(x, y, radius, options) {
        if (![x, y, radius].every(Number.isFinite) || radius <= 0) throw new RangeError("Invalid cover particle.");
        this.setFocalPoint(0.5, 0.5);
        const required = (Math.hypot(this.width, this.height) / 2 + 2) / radius;
        this.animateTo({ x, y, zoom: required }, options);
        return required <= this.settings.maxZoom;
    }

    update(deltaTime) {
        const t = this.transition;
        if (!t) return;
        if (!Number.isFinite(deltaTime) || deltaTime < 0) return;
        t.elapsed += deltaTime;
        const done = this.reducedMotion() || t.duration === 0 || t.elapsed >= t.duration;
        if (done) { this.x = t.x; this.y = t.y; this.zoom = t.zoom; this.transition = null; }
        else {
            const eased = t.easing(t.elapsed / t.duration);
            const u = Number.isFinite(eased) ? Math.max(0, Math.min(1, eased)) : 0;
            this.x = t.fromX + (t.x - t.fromX) * u;
            this.y = t.fromY + (t.y - t.fromY) * u;
            this.zoom = Math.exp(t.logFrom + (t.logTo - t.logFrom) * u);
        }
        this.version++;
    }

    applyToContext(context, pixelRatio = 1) {
        if (this.isIdentity) context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        else context.setTransform(pixelRatio * this.zoom, 0, 0, pixelRatio * this.zoom,
            pixelRatio * this.offsetX, pixelRatio * this.offsetY);
    }

    panelTransform(x, y) {
        return this.isIdentity ? `translate(${x}px, ${y}px)` :
            `matrix(${this.zoom}, 0, 0, ${this.zoom}, ${this.offsetX + x * this.zoom}, ${this.offsetY + y * this.zoom})`;
    }
}
