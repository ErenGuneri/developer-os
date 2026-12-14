import { Particle, ParticleState } from "../engine/Particle.js";

const limit = 3200;
const band = 34;

export class ParticleField {
    constructor() {
        this.waves = [];
        this.points = [];
    }

    fit(width, height, spacing) {
        if (width === this.width && height === this.height && spacing === this.spacing) return;
        this.width = width;
        this.height = height;
        this.spacing = spacing;
        this.waves.length = 0;
        const step = Math.max(spacing, Math.sqrt(width * height / limit));
        const columns = Math.floor(width / step);
        const rows = Math.floor(height / step);
        this.points = [];
        for (let i = 0; i < columns; i++) {
            for (let j = 0; j < rows; j++) {
                const x = (width - (columns - 1) * step) * 0.5 + i * step;
                const y = (height - (rows - 1) * step) * 0.5 + j * step;
                const dot = new Particle(x, y, 1, "#fff");
                dot.fade = Math.min(1, y / 55, (height - y) / 55, x / 35, (width - x) / 35);
                dot.energy = 0;
                this.points.push(dot);
            }
        }
    }

    ripple(x, y) {
        if (this.waves.length === 3) this.waves.shift();
        this.waves.push({ x, y, radius: 0, end: band +
            Math.hypot(Math.max(x, this.width - x), Math.max(y, this.height - y)) });
    }

    update(dt, pointer, settings, reduced) {
        if (reduced) this.waves.length = 0;
        for (let i = this.waves.length - 1; i >= 0; i--) {
            const wave = this.waves[i];
            wave.radius += dt * settings.propagation;
            if (wave.radius > wave.end) this.waves.splice(i, 1);
        }
        for (const dot of this.points) {
            if (reduced) {
                dot.x = dot.targetX = dot.homeX;
                dot.y = dot.targetY = dot.homeY;
                dot.energy = dot.velocityX = dot.velocityY = 0;
                dot.state = ParticleState.IDLE;
                continue;
            }
            let dx = 0, dy = 0, energy = 0;
            if (pointer) {
                const x = dot.homeX - pointer.x, y = dot.homeY - pointer.y;
                const d = Math.sqrt(x * x + y * y);
                if (d < settings.reach) {
                    energy = (1 - d / settings.reach) ** 2;
                    const force = settings.repulsion * energy / (d || 1);
                    dx = x * force;
                    dy = y * force;
                }
            }
            for (let i = 0; i < this.waves.length; i++) {
                const wave = this.waves[i];
                const x = dot.homeX - wave.x, y = dot.homeY - wave.y;
                const d = Math.sqrt(x * x + y * y);
                const pulse = 1 - Math.abs(d - wave.radius) / band;
                if (pulse > 0) {
                    const force = pulse * pulse * settings.ripple;
                    dx += x * force / (d || 1);
                    dy += y * force / (d || 1);
                    energy = Math.max(energy, force / 10);
                }
            }
            dot.energy = Math.min(1, energy);
            if (dx || dy) dot.setReactiveTarget(dot.homeX + dx, dot.homeY + dy);
            else if (dot.state === ParticleState.REACTIVE) dot.returnHome();
            dot.update(dt, 290, 23);
        }
    }

    draw(ctx, settings) {
        ctx.fillStyle = "#fff";
        for (const dot of this.points) {
            const r = settings.size * (1 + dot.energy * 0.9);
            ctx.globalAlpha = dot.fade * Math.min(1, settings.light + dot.energy * 0.7);
            ctx.fillRect(dot.x - r, dot.y - r, 2 * r, 2 * r);
        }
        ctx.globalAlpha = 1;
    }
}
