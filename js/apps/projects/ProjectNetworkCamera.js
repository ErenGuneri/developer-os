import { applyArtworkPose } from "./projectVisuals.js";
import { projectMotion as motion } from "./projectMotionSettings.js";

const neutral = { angle: 0, scale: 1, brightness: 1 };
const clamp = value => Math.max(0, Math.min(1, value));
const mix = (from, to, t) => from + (to - from) * t;
const fade = (p, start, end) => motion.panEase(clamp((p - start) / (end - start)));

export class ProjectNetworkCamera {
    constructor(workspace, network, detail, onFinish) {
        this.workspace = workspace;
        this.network = network;
        this.detail = detail;
        this.detail.hero.style.setProperty("--project-dot-compensation", motion.detailDotScale);
        this.onFinish = onFinish;
        this.active = false;
        this.p = 0;
        this.observer = new ResizeObserver(() => {
            this.needsMeasure = true;
            if (!document.hidden && !this.workspace.closest(".window-preview")?.inert) this.refresh();
        });
    }

    place(node, atHero) {
        if (this.node && this.node !== node) this.park(this.node);
        this.node = node;
        this.active = false;
        this.needsMeasure = false;
        this.frame = null;
        this.observer.disconnect();
        this.network.world.style.removeProperty("transform");
        for (const variable of ["progress", "network-alpha", "label-alpha", "detail-alpha", "detail-offset"]) {
            this.workspace.style.removeProperty(`--projects-camera-${variable}`);
        }
        if (atHero) {
            node.artwork.style.removeProperty("--project-dot-compensation");
            this.detail.hero.append(node.artwork);
            applyArtworkPose(node.artwork, neutral);
        } else {
            this.park(node);
        }
    }

    park(node) {
        node.symbol.append(node.artwork);
        node.artwork.style.removeProperty("--project-dot-compensation");
        applyArtworkPose(node.artwork, node);
    }

    start(node, forward) {
        this.goal = forward ? 1 : 0;
        if (this.active) {
            this.rebase(this.frame);
            return true;
        }
        this.p = forward ? 0 : 1;
        this.velocity = (forward ? 1 : -1) / motion.transitionDuration;
        this.node = node;
        if (!this.measure()) return false;
        this.active = true;
        this.needsMeasure = false;
        this.frame = null;
        this.observer.observe(this.workspace);
        this.observer.observe(this.network.map);
        this.observer.observe(this.detail.hero);
        this.park(node);
        this.paint();
        return true;
    }

    measure() {
        const root = this.workspace.getBoundingClientRect();
        const map = this.network.map.getBoundingClientRect();
        const world = this.network.world.getBoundingClientRect();
        const source = this.node.symbol.getBoundingClientRect();
        const hero = this.detail.hero.getBoundingClientRect();
        if (!root.width || !root.height || !world.width || !world.height || !source.width || !hero.width) return false;
        // Invert the outer desktop transform and current world zoom separately.
        const sx = this.workspace.offsetWidth / root.width;
        const sy = this.workspace.offsetHeight / root.height;
        const wx = this.network.map.offsetWidth / world.width;
        const wy = this.network.map.offsetHeight / world.height;
        const sourceSize = source.width * wx * this.node.scale;
        const previous = this.frame;
        this.geometry = {
            mapX: (map.left - root.left) * sx,
            mapY: (map.top - root.top) * sy,
            x: (source.left + source.width * 0.5 - world.left) * wx,
            y: (source.top + source.height * 0.5 - world.top) * wy,
            targetX: (hero.left + hero.width * 0.5 - root.left) * sx,
            targetY: (hero.top + hero.height * 0.5 - root.top) * sy,
            sourceSize,
            logZoom: Math.log(hero.width * sx / sourceSize)
        };
        this.rebase(previous);
        return true;
    }

    rebase(previous) {
        this.correction = null;
        if (!previous || this.p === this.goal) return;
        const base = this.sample();
        // Preserve apparent center and size across a layout change, then settle at the new anchor.
        const x = previous.x - base.x;
        const y = previous.y - base.y;
        const logSize = Math.log(previous.size / base.size);
        if (Math.abs(x) + Math.abs(y) + Math.abs(logSize) > 1e-6) {
            this.correction = { p: this.p, x, y, logSize };
        }
    }

    refresh() {
        if (!this.active || !this.needsMeasure || !this.measure()) return;
        this.needsMeasure = false;
        this.paint();
    }

    sample() {
        const g = this.geometry;
        const pan = motion.panEase(this.p);
        const remaining = this.correction
            ? 1 - motion.panEase(clamp((this.p - this.correction.p) / (this.goal - this.correction.p)))
            : 0;
        const zoom = Math.exp(g.logZoom * motion.zoomEase(this.p) + (this.correction?.logSize ?? 0) * remaining);
        return {
            x: mix(g.mapX + g.x, g.targetX, pan) + (this.correction?.x ?? 0) * remaining,
            y: mix(g.mapY + g.y, g.targetY, pan) + (this.correction?.y ?? 0) * remaining,
            zoom,
            size: g.sourceSize * zoom
        };
    }

    paint() {
        const frame = this.sample();
        const g = this.geometry;
        const x = frame.x - g.mapX - g.x * frame.zoom;
        const y = frame.y - g.mapY - g.y * frame.zoom;
        const atIdentity = this.p === 0 && (this.goal === 0 || !this.correction);
        this.network.world.style.transform = atIdentity ? "none" : `matrix(${frame.zoom},0,0,${frame.zoom},${x},${y})`;
        const settle = motion.panEase(this.p);
        const dotScale = Math.exp(-Math.max(0, Math.log(frame.zoom)) * motion.dotZoomCompensation);
        // Both mounts share the same radius at the exact detail endpoint.
        this.node.artwork.style.setProperty("--project-dot-compensation", mix(dotScale, motion.detailDotScale, settle));
        applyArtworkPose(this.node.artwork, {
            angle: this.node.angle * (1 - settle),
            scale: this.node.scale,
            brightness: mix(this.node.brightness, 1, settle)
        });
        const reveal = fade(this.p, motion.detailRevealStart, motion.detailRevealEnd);
        this.workspace.style.setProperty("--projects-camera-progress", this.p);
        this.workspace.style.setProperty("--projects-camera-network-alpha", 1 - fade(this.p, motion.networkFadeStart, motion.networkFadeEnd));
        this.workspace.style.setProperty("--projects-camera-label-alpha", 1 - fade(this.p, motion.labelFadeStart, motion.labelFadeEnd));
        this.workspace.style.setProperty("--projects-camera-detail-alpha", reveal);
        this.workspace.style.setProperty("--projects-camera-detail-offset", `${(1 - reveal) * motion.detailRevealOffset}px`);
        this.frame = frame;
    }

    update(dt, reduced) {
        if (reduced) {
            this.onFinish(this.goal === 1);
            return;
        }
        this.refresh();
        const rate = 1 / motion.transitionDuration;
        const target = this.goal ? rate : -rate;
        const change = Math.min(Math.abs(target - this.velocity), dt * 2 * rate / motion.reverseTurnSeconds);
        const next = this.velocity + Math.sign(target - this.velocity) * change;
        this.p = clamp(this.p + dt * (this.velocity + next) * 0.5);
        this.velocity = next;
        this.paint();
        if (this.p === this.goal) this.onFinish(this.goal === 1);
    }
}
