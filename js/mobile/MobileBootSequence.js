import { projectMotion } from "../apps/projects/projectMotionSettings.js";

const referenceDuration = 2.7;
const clamp = n => Math.max(0, Math.min(1, n));
const ease = (time, start, end) => projectMotion.panEase(clamp((time - start) / (end - start)));

// The six values are separate from the approved mobile preset.
export const bootControls = [
    ["duration", "Boot duration", referenceDuration, 1.8, 4.5, 0.1, "s"],
    ["yaw", "Opening yaw", 32, -45, 45, 1, "°"],
    ["nodeStagger", "Node stagger", 0.05, 0, 0.085, 0.005, "s"],
    ["gridDuration", "Grid wave duration", 0.9, 0.55, 1.3, 0.05, "s"],
    ["signalStagger", "Signal stagger", 0.04, 0, 0.065, 0.005, "s"],
    ["hudDuration", "HUD reveal", 0.3, 0.15, 0.45, 0.05, "s"]
];

export const bootDefaults = Object.freeze(Object.fromEntries(
    bootControls.map(([key, , value]) => [key, value])
));

export class MobileBootSequence {
    settings = { ...bootDefaults };
    active = false;
    elapsed = 0;

    constructor(level, hud, skip) {
        this.level = level;
        this.hud = hud;
        this.skip = skip;
        this.dots = [...level.hub.querySelectorAll("circle")].map(dot => ({
            dot, x: Number(dot.getAttribute("cx")), y: Number(dot.getAttribute("cy")),
            radius: Number(dot.getAttribute("r")), opacity: dot.getAttribute("opacity")
        }));
        this.nodes = level.nodes.map(() => ({}));
        this.grid = {};
    }

    start() {
        this.active = true;
        this.elapsed = 0;
        this.lastCore = undefined;
        this.level.element.inert = this.hud.inert = true;
        this.skip.hidden = false;
    }

    finish() {
        if (!this.active) return;
        this.active = false;
        this.level.element.inert = this.hud.inert = false;
        this.hud.style.opacity = "";
        const focused = document.activeElement === this.skip;
        this.skip.hidden = true;
        this.level.hub.style.color = "";
        for (const { dot, x, y, radius, opacity } of this.dots) {
            dot.setAttribute("cx", x);
            dot.setAttribute("cy", y);
            dot.setAttribute("r", radius);
            dot.setAttribute("opacity", opacity);
        }
        for (const { button } of this.level.nodes) {
            button.style.removeProperty("--boot-accent");
            button.style.removeProperty("--boot-outline");
        }
        document.documentElement.removeAttribute("data-mobile-boot");
        return focused;
    }

    advance(dt) {
        const before = this.elapsed;
        this.elapsed = Math.min(this.settings.duration, before + dt);
        // Ramp the regular scene clock from zero through its first 300 ms.
        const ready = this.settings.duration * (2.4 / referenceDuration);
        const from = Math.max(0, before - ready);
        const to = Math.max(0, this.elapsed - ready);
        return (to * to - from * from) / (2 * (this.settings.duration - ready));
    }

    sample() {
        const { level, settings } = this;
        const time = this.elapsed * referenceDuration / settings.duration;
        const localSeconds = referenceDuration / settings.duration;
        const pull = ease(time, 0.4, 1.04);
        const formation = ease(time, 0.4, 0.98);
        const turn = ease(time, 0.95, 1.86);
        const centerY = level.height / 2;
        this.y = centerY + (level.cy - centerY) * pull;
        this.yaw = settings.yaw * Math.PI / 180 * (1 - turn);
        this.pitch = turn === 1 ? 0 : -0.065 * Math.sin(Math.PI * turn);
        this.cameraScale = 0.84 + 0.16 * pull;
        this.hudReveal = ease(time, Math.max(2.24, referenceDuration - settings.hudDuration * localSeconds), referenceDuration);
        this.hud.style.opacity = this.hudReveal;
        this.grid.x = level.cx;
        this.grid.y = this.y;
        this.grid.zoom = 1 + 0.34 * (1 - pull);
        const front = clamp((time - 0.4) / (settings.gridDuration * localSeconds));
        this.gridComplete = front === 1 && pull === 1;
        this.grid.front = front * (Math.hypot(level.cx, Math.max(this.y, level.height - this.y)) + 74);
        this.flow = ease(time, 2.29, 2.62);

        this.updateCore(formation);
        for (const [index, node] of this.nodes.entries()) {
            const offset = index * settings.nodeStagger * localSeconds;
            const launch = Math.min(1.37, 0.98 + offset);
            const formed = Math.min(1.92, launch + 0.55);
            node.spread = ease(time, launch, formed);
            node.alpha = ease(node.spread, 0.04, 0.56);
            node.outline = ease(node.spread, 0, 0.86);
            node.icon = ease(time, launch + 0.22, formed);
            const ignition = Math.min(2.04, 1.77 + index * settings.signalStagger * localSeconds);
            node.extent = ease(time, ignition - 0.035, ignition + 0.31);
            node.signal = clamp((time - ignition) / 0.36);
            node.pulse = ease(node.signal, 0, 0.12) * (1 - ease(node.signal, 0.91, 1));
            const received = ease(time, ignition + 0.33, ignition + 0.42);
            node.tint = index === 0 ? received : received * (1 - ease(time, ignition + 0.42, 2.61));
        }
        return this;
    }

    updateCore(formation) {
        // The opening point is the center circle of the real root SVG.
        const startRadius = 1.5 * 24 / (this.level.core * 2 * 0.95);
        if (formation === this.lastCore && (formation === 1 || startRadius === this.lastRadius)) return;
        this.lastCore = formation;
        this.lastRadius = startRadius;
        this.level.hub.style.color = `color-mix(in srgb, #fff ${(1 - formation) * 100}%, var(--app-secondary))`;
        for (const { dot, x, y, radius, opacity } of this.dots) {
            const center = x === 12 && y === 12;
            dot.setAttribute("cx", 12 + (x - 12) * formation);
            dot.setAttribute("cy", 12 + (y - 12) * formation);
            dot.setAttribute("r", center ? startRadius + (radius - startRadius) * formation : radius);
            const arrival = ease(formation, 0.05 + Math.hypot(x - 12, y - 12) * 0.025, 0.84);
            dot.setAttribute("opacity", center ? 1 + (Number(opacity) - 1) * formation : Number(opacity) * arrival);
        }
    }
}
