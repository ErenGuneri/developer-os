import { buildGlowSprite } from "./LocalCanvasDrawing.js";

export class PointCloudRenderer {
    constructor(canvas) {
        this.ctx = canvas.getContext("2d");
    }

    draw(points, settings, width, height, dpr) {
        const ctx = this.ctx;
        const { radius, sizeByDepth, depthShading, brightness, opacity, accentColor, baseColor, glowIntensity, glowRadius } = settings;
        const glowing = glowIntensity > 0 && glowRadius > 0;
        if (glowing && this.glowColor !== accentColor) {
            this.glow = buildGlowSprite(accentColor, this.glow);
            this.glowColor = accentColor;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        let drawn = 0;
        for (const p of points) {
            const point = p.point;
            const size = radius * (sizeByDepth ? p.size : 1);
            const depthAlpha = depthShading ? 0.35 + 0.65 * p.depthCue : 1;
            const shade = depthShading ? 0.57 + 0.43 * p.depthCue : 1;
            const alpha = Math.min(1, opacity * point.opacity * depthAlpha * shade * p.light * brightness * (point.brightness ?? 1));
            if (alpha < 0.001) continue;
            drawn++;
            if (glowing) {
                const glow = glowRadius + size;
                ctx.globalAlpha = alpha * glowIntensity * (point.accent ? 1 : 0.35) * (point.glow ?? 1);
                ctx.drawImage(this.glow, p.x - glow, p.y - glow, glow * 2, glow * 2);
            }
            ctx.globalAlpha = alpha;
            ctx.fillStyle = point.color ?? (point.accent ? accentColor : baseColor);
            ctx.beginPath();
            ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        return drawn;
    }

    dispose() {
        if (this.glow) this.glow.width = this.glow.height = 0;
        this.glow = this.ctx = null;
    }
}
