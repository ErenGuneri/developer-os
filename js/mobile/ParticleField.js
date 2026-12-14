import { Particle, ParticleState } from "../engine/Particle.js";

const limit = 3200;
const band = 34;
const nearest = (distance, span) => distance - Math.round(distance / span) * span;

export class ParticleField {
    constructor() {
        this.waves = [];
        this.points = [];
        this.camera = { x: 0, y: 0, zoom: 1 };
    }

    fit(width, height, spacing) {
        if (width === this.width && height === this.height && spacing === this.spacing) return;
        this.width = width;
        this.height = height;
        this.spacing = spacing;
        this.moving = false;
        this.waves.length = 0;
        const step = Math.max(spacing, Math.sqrt(width * height / limit));
        const columns = Math.max(1, Math.floor(width / step));
        const rows = Math.max(1, Math.floor(height / step));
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

    setCamera(history, progress, factor) {
        let x = 0, y = 0, zoom = 1;
        for (let i = 0; i < history.length; i++) {
            const { anchorX, anchorY } = history[i];
            const scale = factor ** (i === history.length - 1 ? progress : 1);
            x = x * scale + (1 - scale) * anchorX * this.width;
            y = y * scale + (1 - scale) * anchorY * this.height;
            zoom *= scale;
        }
        Object.assign(this.camera, { x, y, zoom });
    }

    ripple(screenX, screenY) {
        const { x, y, zoom } = this.camera;
        const u = (screenX - x) / zoom, v = (screenY - y) / zoom;
        this.moving = true;
        if (this.waves.length === 3) this.waves.shift();
        this.waves.push({ x: u, y: v, radius: 0, end: band + Math.hypot(this.width, this.height) });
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
        const { x: offsetX, y: offsetY, zoom } = this.camera;
        const pointerX = pointer && (pointer.x - offsetX) / zoom;
        const pointerY = pointer && (pointer.y - offsetY) / zoom;
        const reach = settings.reach / zoom;
        const centerX = (this.width / 2 - offsetX) / zoom;
        const centerY = (this.height / 2 - offsetY) / zoom;
        for (const dot of this.points) {
            if (reduced) {
                dot.x = dot.targetX = dot.homeX;
                dot.y = dot.targetY = dot.homeY;
                dot.energy = dot.velocityX = dot.velocityY = 0;
                dot.state = ParticleState.IDLE;
                continue;
            }
            let dx = 0, dy = 0, energy = 0;
            const homeX = centerX + nearest(dot.homeX - centerX, this.spanX);
            const homeY = centerY + nearest(dot.homeY - centerY, this.spanY);
            if (pointer) {
                const x = homeX - pointerX, y = homeY - pointerY;
                const d = Math.sqrt(x * x + y * y);
                if (d < reach) {
                    energy = (1 - d / reach) ** 2;
                    const force = settings.repulsion * energy / ((d || 1) * zoom);
                    dx = x * force;
                    dy = y * force;
                }
            }
            for (let i = 0; i < this.waves.length; i++) {
                const wave = this.waves[i];
                const x = homeX - wave.x, y = homeY - wave.y;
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

    draw(ctx, settings, reveal = null) {
        const { x: offsetX, y: offsetY, zoom } = this.camera;
        const cx = this.width / 2, cy = this.height / 2;
        const worldX = (cx - offsetX) / zoom, worldY = (cy - offsetY) / zoom;
        if (reveal && !reveal.front) return;
        ctx.fillStyle = "#fff";
        for (const dot of this.points) {
            // Choose the periodic copy nearest the viewport center, then apply its spring offset.
            let x = cx + (nearest(dot.homeX - worldX, this.spanX) + dot.x - dot.homeX) * zoom;
            let y = cy + (nearest(dot.homeY - worldY, this.spanY) + dot.y - dot.homeY) * zoom;
            let emergence = 1;
            if (reveal) {
                const dx = x - reveal.x, dy = y - reveal.y;
                const progress = Math.max(0, Math.min(1, (reveal.front - Math.hypot(dx, dy)) / 74));
                if (!progress) continue;
                emergence = progress * progress * (3 - 2 * progress);
                x = reveal.x + dx * reveal.zoom;
                y = reveal.y + dy * reveal.zoom;
            }
            const fade = Math.max(0, Math.min(1, y / 38, (this.height - y) / 38, x / 24, (this.width - x) / 24));
            if (!fade) continue;
            const r = settings.size * (1 + dot.energy * 0.9) * zoom;
            ctx.globalAlpha = emergence * fade * Math.min(1, settings.light + dot.energy * 0.7);
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
}
