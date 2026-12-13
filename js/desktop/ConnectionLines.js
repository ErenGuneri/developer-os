import { windowFocusSettings } from "../windows/WindowManager.js";
import { updateConnectionParticles, yieldConnectionParticles } from "./ConnectionParticles.js";

export const connectionSettings = {
    style: "diagonal",
    renderMode: "hybrid",
    particleSpacing: 10,
    lengthHysteresis: 16,
    maxParticleSpacing: 24,
    decorativeFraction: 0.12,
    windowReserve: 400,
    hybridOpacity: 0.2,
    hybridWidth: 0.5,
    lineWidth: 1,
    lineOpacity: 0.65,
    anchorRadius: 2,
    anchorBoost: 24,
    activeBrightness: 232,
    inactiveBrightness: 130,
    revealSeconds: 0.32,
    retractSeconds: 0.22,
    initialReveal: 0.2,
    horizontalLead: 16,
    hideBelowWidth: 761
};

export const connectionStyles = ["straight", "diagonal"];

// Pure routing in CSS pixels. Steep diagonal routes use a vertical bridge
// between two 45-degree transitions; no side selection or obstacle routing.
export function createConnectionRoute(x1, y1, x2, y2, style, lead = connectionSettings.horizontalLead) {
    const points = [{ x: x1, y: y1 }];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const sx = Math.sign(dx) || 1;
    const sy = Math.sign(dy);
    if (style === "straight") {
        const middle = (x1 + x2) / 2;
        points.push({ x: middle, y: y1 }, { x: middle, y: y2 });
    } else if (style === "diagonal") {
        const run = Math.max(0, Math.abs(dx) - Math.min(lead, Math.abs(dx) / 4) * 2);
        const diagonal = Math.min(Math.abs(dy), run);
        const horizontal = (Math.abs(dx) - diagonal) / 2;
        points.push({ x: x1 + sx * horizontal, y: y1 });
        if (Math.abs(dy) <= run) {
            points.push({ x: x2 - sx * horizontal, y: y2 });
        } else {
            points.push(
                { x: x1 + sx * (horizontal + diagonal / 2), y: y1 + sy * diagonal / 2 },
                { x: x1 + sx * (horizontal + diagonal / 2), y: y2 - sy * diagonal / 2 },
                { x: x2 - sx * horizontal, y: y2 }
            );
        }
    }
    points.push({ x: x2, y: y2 });
    let length = 0;
    for (let i = 1; i < points.length; i++) {
        points[i].distance = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
        length += points[i].distance;
    }
    return { points, length };
}

export class ConnectionLines {
    constructor(canvas, engine, launcher, manager, settings = {}) {
        this.canvas = canvas;
        this.ctx = canvas.getContext("2d");
        this.engine = engine;
        this.launcher = launcher;
        this.manager = manager;
        manager.beforeWindowGeometry = () => yieldConnectionParticles(this);
        this.settings = { ...connectionSettings, ...settings };
        this.entries = [];
        this.dirty = true;
        this.paintDirty = true;
        this.width = 0;
        this.height = 0;
        this.pixelRatio = 0;
        this.motion = window.matchMedia("(prefers-reduced-motion: reduce)");
        this.invalidate = () => { this.dirty = true; };
        this.observer = new ResizeObserver(this.invalidate);
        this.observer.observe(launcher);
        this.observer.observe(engine.canvas);
        launcher.addEventListener("scroll", this.invalidate);
        window.addEventListener("resize", this.invalidate);
    }

    register(windowEntry, anchor) {
        const entry = { windowEntry, anchor, id: `connection-${windowEntry.preview.panel?.id ?? this.entries.length}`, origin: null, route: null, progress: 0, brightness: 0, visible: false };
        this.entries.push(entry);
        managerLayer(this.manager, entry.id);
        this.observer.observe(windowEntry.launcher);
        this.dirty = true;
        return entry;
    }

    setRenderMode(mode) {
        if (!["solid", "particle", "hybrid"].includes(mode)) return;
        this.settings.renderMode = mode;
        this.paintDirty = true;
    }

    setStyle(style) {
        if (!connectionStyles.includes(style) || style === this.settings.style) return;
        this.settings.style = style;
        for (const entry of this.entries) entry.route = null;
        this.paintDirty = true;
    }

    measure() {
        const bounds = this.engine.canvas.getBoundingClientRect();
        this.offsetX = bounds.left;
        this.offsetY = bounds.top;
        const clip = this.launcher.getBoundingClientRect();
        for (const entry of this.entries) {
            const button = entry.windowEntry.launcher.getBoundingClientRect();
            const anchor = entry.anchor.getBoundingClientRect();
            entry.origin = { x: anchor.left + anchor.width / 2, y: anchor.top + anchor.height / 2 };
            entry.visible = button.top >= clip.top && button.bottom <= clip.bottom &&
                button.left >= clip.left && button.right <= clip.right;
        }
        this.dirty = false;
        this.paintDirty = true;
    }

    update(deltaTime) {
        const { settings, engine } = this;
        const dpr = window.devicePixelRatio || 1;
        if (this.width !== engine.width || this.height !== engine.height || this.pixelRatio !== dpr) {
            this.width = engine.width;
            this.height = engine.height;
            this.pixelRatio = dpr;
            this.canvas.width = Math.round(this.width * dpr);
            this.canvas.height = Math.round(this.height * dpr);
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            this.dirty = true;
        }
        if (this.dirty) this.measure();
        if (this.suspended) return;
        const reduced = this.motion.matches;
        for (const entry of this.entries) {
            const { windowEntry } = entry;
            let origin = entry.origin;
            // Launcher remains screen-anchored in this foundation stage. Convert
            // its cached screen origin into the same world space as the window.
            if (engine.camera && !engine.camera.isIdentity) {
                origin = engine.camera.screenToWorld(entry.origin.x - this.offsetX, entry.origin.y - this.offsetY,
                    entry.worldOrigin ??= {});
            }
            const { preview } = windowEntry;
            const enabled = entry.visible && this.width >= settings.hideBelowWidth;
            const wanted = preview.isOpen && enabled;
            // Reveal begins alongside border formation, then follows the panel's
            // existing reveal. Retraction and reversal continue from current progress.
            const target = wanted ? Math.max(entry.progress, settings.initialReveal, preview.opacity) : 0;
            const before = entry.progress;
            if (!enabled) entry.progress = 0;
            else if (reduced) entry.progress = wanted ? 1 : 0;
            else {
                const step = Math.max(0, deltaTime) / (wanted ? settings.revealSeconds : settings.retractSeconds);
                entry.progress += Math.sign(target - entry.progress) * Math.min(Math.abs(target - entry.progress), step);
            }
            const focus = reduced ? Number(this.manager.activeWindow === windowEntry) :
                (windowEntry.brightness - windowFocusSettings.inactiveBrightness) /
                (windowFocusSettings.activeBrightness - windowFocusSettings.inactiveBrightness);
            const brightness = Math.round(settings.inactiveBrightness +
                Math.max(0, Math.min(1, focus)) * (settings.activeBrightness - settings.inactiveBrightness));
            if (entry.progress !== before || brightness !== entry.brightness) this.paintDirty = true;
            entry.brightness = brightness;
            if (!entry.progress || !preview.geometry) {
                this.engine.releaseShape(entry.id);
                entry.particleKey = null;
                continue;
            }
            // A fixed left-edge midpoint avoids endpoint switching. Use the same
            // CSS-pixel model as the panel; no window DOM reads during gestures.
            const geometry = preview.geometry;
            const x = this.offsetX + geometry.x;
            const y = this.offsetY + geometry.y + geometry.rows * geometry.spacing / 2;
            if (!entry.route || entry.x !== x || entry.y !== y || entry.sx !== origin.x || entry.sy !== origin.y) {
                entry.x = x; entry.y = y; entry.sx = origin.x; entry.sy = origin.y;
                entry.route = createConnectionRoute(origin.x, origin.y, x, y, settings.style, settings.horizontalLead);
                this.paintDirty = true;
            }
            updateConnectionParticles(this, entry);
        }
    }

    render() {
        const camera = this.engine.camera;
        if (camera && this.cameraVersion !== camera.version) {
            this.cameraVersion = camera.version;
            this.paintDirty = true;
        }
        if (!this.paintDirty) return;
        this.paintDirty = false;
        const { ctx, settings } = this;
        ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
        ctx.clearRect(0, 0, this.width, this.height);
        camera?.applyToContext(ctx, this.pixelRatio);
        ctx.lineWidth = settings.lineWidth;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        for (const entry of this.entries) {
            if (!entry.progress || !entry.route) continue;
            const { points, length } = this.renderRoutes?.get(entry.id) ?? entry.route;
            let remaining = length * entry.progress;
            let x = points[0].x;
            let y = points[0].y;
            ctx.beginPath();
            ctx.moveTo(x, y);
            for (let i = 1; i < points.length; i++) {
                const point = points[i];
                if (!point.distance) continue;
                const fraction = Math.min(1, remaining / point.distance);
                x = points[i - 1].x + (point.x - points[i - 1].x) * fraction;
                y = points[i - 1].y + (point.y - points[i - 1].y) * fraction;
                ctx.lineTo(x, y);
                remaining -= point.distance;
                if (remaining <= 0) break;
            }
            const brightness = entry.brightness;
            ctx.strokeStyle = `rgb(${brightness}, ${brightness}, ${brightness})`;
            ctx.lineWidth = entry.particlesActive && settings.renderMode === "hybrid" ? settings.hybridWidth : settings.lineWidth;
            ctx.globalAlpha = entry.particlesActive ? (settings.renderMode === "hybrid" ? settings.hybridOpacity : 0) : settings.lineOpacity;
            ctx.stroke();
            const dot = Math.min(255, brightness + settings.anchorBoost);
            ctx.fillStyle = `rgb(${dot}, ${dot}, ${dot})`;
            ctx.globalAlpha = Math.min(1, entry.progress * 5);
            ctx.beginPath();
            ctx.arc(points[0].x, points[0].y, settings.anchorRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(x, y, settings.anchorRadius, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    destroy() {
        this.observer.disconnect();
        this.launcher.removeEventListener("scroll", this.invalidate);
        window.removeEventListener("resize", this.invalidate);
        this.ctx.clearRect(0, 0, this.width, this.height);
        for (const entry of this.entries) this.engine.releaseShape(entry.id);
        this.entries.length = 0;
    }
}

function managerLayer(manager, id) {
    manager.shapeLayers?.set(id, { context: null, color: "#828282" });
}
