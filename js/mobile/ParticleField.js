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
        this.moving = false;
        this.waves.length = 0;
        const step = Math.max(spacing, Math.sqrt(width * height / limit));
        const columns = Math.floor(width / step);
        const rows = Math.floor(height / step);
        this.step = step;
        this.spanX = columns * step;
        this.spanY = rows * step;
        this.points = [];
        for (let i = 0; i < columns; i++) {
            for (let j = 0; j < rows; j++) {
                const x = (width - (columns - 1) * step) * 0.5 + i * step;
                const y = (height - (rows - 1) * step) * 0.5 + j * step;
                const dot = new Particle(x, y, 1, "#fff");
                dot.energy = 0;
                this.points.push(dot);
            }
        }
    }

    ripple(x, y) {
        this.moving = true;
        if (this.waves.length === 3) this.waves.shift();
        this.waves.push({ x, y, radius: 0, end: band +
            Math.hypot(Math.max(x, this.width - x), Math.max(y, this.height - y)) });
    }

    update(dt, pointer, settings, reduced) {
        if (!this.moving && !pointer) return;
        if (reduced) this.waves.length = 0;
        for (let i = this.waves.length - 1; i >= 0; i--) {
            const wave = this.waves[i];
            wave.radius += dt * settings.propagation;
            if (wave.radius > wave.end) this.waves.splice(i, 1);
        }
        this.moving = this.waves.length > 0;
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
            if (dot.state !== ParticleState.IDLE) this.moving = true;
        }
    }

    draw(ctx, settings, camera, parent) {
        // A deeper plane travels whole grid cells, so the next level lands on
        // the same desktop lattice. Leave spring homes in simulation space.
        const step = this.step;
        const dx = camera ? Math.round((parent.cx - camera.node.x) / (step * 3)) * step * camera.p : 0;
        const dy = camera ? Math.round((parent.cy - camera.node.y) / (step * 3)) * step * camera.p : 0;
        const zoom = camera ? 1 + Math.sin(Math.PI * camera.p) * 0.12 : 1;
        const cx = this.width / 2, cy = this.height / 2;
        ctx.fillStyle = "#fff";
        for (const dot of this.points) {
            const r = settings.size * (1 + dot.energy * 0.9) * zoom;
            let x = dot.x, y = dot.y;
            if (camera) {
                const u = dot.homeX + dx - cx, v = dot.homeY + dy - cy;
                x = cx + (x + dx - cx - Math.round(u / this.spanX) * this.spanX) * zoom;
                y = cy + (y + dy - cy - Math.round(v / this.spanY) * this.spanY) * zoom;
            }
            const fade = Math.max(0, Math.min(1, y / 38, (this.height - y) / 38, x / 24, (this.width - x) / 24));
            ctx.globalAlpha = fade * Math.min(1, settings.light + dot.energy * 0.7);
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
}
