import { buildGlowSprite } from "./LocalCanvasDrawing.js";
const colorChannel = (v,quantize) => Math.min(255,Math.max(0,quantize?Math.round(v*255/8)*8:Math.round(v*255)));

export class PointCloudRenderer {
    constructor(canvas) {
        this.ctx = canvas.getContext("2d");
        this.glowSprites = new Map();
        this.colors = new Map();
    }

    color(rgb, quantize = false) {
        const key = colorChannel(rgb[0],quantize) << 16 | colorChannel(rgb[1],quantize) << 8 | colorChannel(rgb[2],quantize);
        let hex = this.colors.get(key);
        if (!hex) {
            hex = `#${key.toString(16).padStart(6,"0")}`;
            if(this.colors.size >= 512) this.colors.delete(this.colors.keys().next().value);
            this.colors.set(key, hex);
        }
        return hex;
    }
    sprite(color) {
        let sprite = this.glowSprites.get(color);
        if (sprite) { this.glowSprites.delete(color); this.glowSprites.set(color,sprite); return sprite; }
        if (this.glowSprites.size >= 64) {
            const key = this.glowSprites.keys().next().value;
            sprite = this.glowSprites.get(key); this.glowSprites.delete(key);
        }
        sprite = buildGlowSprite(color,sprite); this.glowSprites.set(color,sprite); return sprite;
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
            const resolved = Boolean(point.rgb);
            const size = (resolved ? point.radius : radius) * (sizeByDepth ? p.size : 1);
            const depthAlpha = depthShading ? 0.35 + 0.65 * p.depthCue : 1;
            const shade = depthShading ? 0.57 + 0.43 * p.depthCue : 1;
            const alpha = Math.min(1, (resolved ? 1 : opacity * brightness) * point.opacity * (point.participation ?? 1) *
                depthAlpha * shade * p.light * (point.brightness ?? 1));
            if (alpha < 0.001) continue;
            drawn++;
            const bodyColor = resolved ? this.color(point.rgb) : point.color ?? (point.accent ? accentColor : baseColor);
            const haloStrength = resolved ? point.glow : glowIntensity * (point.accent ? 1 : 0.35) * (point.glow ?? 1);
            const haloRadius = resolved ? point.glowRadius : glowRadius;
            if (haloStrength > 0 && haloRadius > 0) {
                const glow = haloRadius + size;
                const haloColor = resolved ? this.color(point.glowRGB, Boolean(point.transient)) : bodyColor;
                const sprite = resolved || point.animated ? this.sprite(haloColor) : this.glow;
                ctx.globalAlpha = Math.min(1,alpha * haloStrength);
                ctx.drawImage(sprite, p.x - glow, p.y - glow, glow * 2, glow * 2);
            }
            ctx.globalAlpha = alpha;
            ctx.fillStyle = bodyColor;
            ctx.beginPath();
            ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        return drawn;
    }

    dispose() {
        if (this.glow) this.glow.width = this.glow.height = 0;
        for(const sprite of this.glowSprites.values()) sprite.width=sprite.height=0;
        this.glowSprites.clear(); this.colors.clear();
        this.glow = this.ctx = null;
    }
}
