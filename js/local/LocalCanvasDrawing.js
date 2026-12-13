import { parseVisualColor } from "../engine/ParticleVisuals.js";

export function buildGlowSprite(color, canvas = document.createElement("canvas")) {
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d"), [r, g, b] = parseVisualColor(color);
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, `rgba(${r},${g},${b},0.45)`);
    gradient.addColorStop(0.3, `rgba(${r},${g},${b},0.15)`);
    gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    return canvas;
}

export function containedCanvasPoint(canvas, width, height, x, y, out) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / Math.max(1, width), rect.height / Math.max(1, height));
    out.x = (x - rect.left - (rect.width - width * scale) / 2) / (scale || 1);
    out.y = (y - rect.top - (rect.height - height * scale) / 2) / (scale || 1);
    return out;
}
