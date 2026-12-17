import { DetailScroll } from "./DetailScroll.js";
import { mountProjectVisual } from "../apps/projects/projectVisuals.js";
import { projects } from "../apps/projects/projectData.js";
import { projectMotion } from "../apps/projects/projectMotionSettings.js";
import { positionConstellation, spatialAnchor, spatialPose, turn } from "./Constellation.js";

// Importing desktop/applications.js also loads the desktop Projects UI. Keep the
// experimental root independent and share only the icon files and project records.
export const root = {
    id: "root", title: "Root network",
    children: [
        { id: "projects", title: "Projects", children: projects },
        { id: "resume", title: "Resume" },
        { id: "contact", title: "Contact" },
        { id: "terminal", title: "Terminal" },
        { id: "media-player", title: "Media Player" },
        { id: "about", title: "About Me" }
    ]
};

const tau = 2 * Math.PI;
export const clamp = x => Math.max(0, Math.min(1, x));
const ease = { Smooth: projectMotion.panEase, Quintic: projectMotion.zoomEase, Linear: t => t };

function dotOutline(className, points, arrow = "") {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", className);
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = "<g>" + points.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.55"/>`).join("") + "</g>" + arrow;
    return svg;
}

const squareDots = Array.from({ length: 48 }, (_, index) => {
    const offset = (index % 12) * 7;
    return [[8 + offset, 8], [92, 8 + offset], [92 - offset, 92], [8, 92 - offset]][Math.floor(index / 12)];
});
const ringDots = Array.from({ length: 52 }, (_, i) => {
    const angle = i * tau / 52;
    return [50 + Math.cos(angle) * 45, 50 + Math.sin(angle) * 45];
});

function makeNode(item, index, count) {
    const button = document.createElement("button");
    button.className = "node";
    button.dataset.id = item.id;
    let artwork;
    if (item.symbol) {
        button.classList.add("project");
        artwork = mountProjectVisual(button, item, "node");
    } else {
        button.append(dotOutline("node-outline", squareDots));
        artwork = document.createElement("img");
        artwork.src = new URL(`../../assets/icons/${item.id}.svg`, import.meta.url);
        artwork.alt = "";
        button.append(artwork);
    }
    artwork.classList.add("node-artwork");
    if (item.children?.length) {
        button.append(dotOutline("core-return", ringDots, '<path d="M48 35 33 50l15 15M34 50h33"/>'));
    }
    const label = document.createElement("span");
    label.textContent = item.title;
    button.append(label);
    return { item, button, artwork, anchor: index * tau / count - Math.PI / 2,
        xyz: spatialAnchor(index, count), world: spatialPose(), projection: spatialPose(),
        phase: index * 2.39996 + count, x: 0, y: 0, scale: 1 };
}

export class Level {
    constructor(item, origin = null, wake) {
        this.origin = origin;
        this.hub = origin?.button ?? document.createElement("div");
        if (!origin) {
            this.hub.className = "node hub";
            mountProjectVisual(this.hub, { symbol: "index" }, "hub");
        }
        this.item = item;
        this.time = this.angle = this.velocity = this.signal = 0;
        this.resetCamera();
        this.projection = spatialPose();
        this.element = document.createElement("div");
        this.element.className = "level";
        if (!origin) this.element.append(this.hub);
        this.element.setAttribute("role", "group");
        this.element.setAttribute("aria-label", item.title);
        this.nodes = (item.children ?? []).map((child, i, list) => makeNode(child, i, list.length));
        if (this.nodes.length) {
            for (const node of this.nodes) this.element.append(node.button);
            this.status = document.createElement("div");
            this.status.className = "core-status";
            this.status.innerHTML = '<strong></strong><small></small>';
            this.status.firstElementChild.textContent = item.title;
            this.status.lastElementChild.textContent = `${String(this.nodes.length).padStart(2, "0")} nodes`;
            this.element.append(this.status);
        } else {
            const article = document.createElement("article");
            article.className = "leaf";
            const title = document.createElement("h2");
            title.tabIndex = -1;
            title.textContent = item.title;
            article.append(title);
            this.article = article;
            if (item.readContent) {
                this.detail = new DetailScroll(this, title, wake);
                this.pane = this.detail.pane;
            } else {
                const summary = document.createElement("p");
                summary.textContent = item.description ?? "Application preview pending.";
                article.append(summary);
                this.element.append(article);
            }
        }
    }

    layout(width, height, settings, hudHeight) {
        this.width = width;
        this.height = height;
        this.hudHeight = hudHeight;
        this.cx = width / 2;
        const nodeLabelRoom = height < 420 ? 24 : 32;
        this.cy = this.nodes.length ? (hudHeight + height - nodeLabelRoom) / 2 : height / 2 - Math.min(46, height * 0.1);
        this.size = Math.min(settings.node, Math.max(46, height * 0.15), Math.max(46, width * 0.18));
        this.element.style.setProperty("--size", this.size + "px");
        const portfolioOrbit = this.item.id === "projects" && settings.layout === "Orbit";
        this.element.classList.toggle("portfolio-orbit", portfolioOrbit);
        const margin = settings.amplitude * 1.4 + 5;
        const roomX = Math.max(1, this.cx - (this.item.id === "projects" ? 58 : 49) - margin);
        const roomY = Math.max(1, this.cy - hudHeight - this.size / 2 - margin);
        const minor = Math.min(roomX, roomY, 265);
        const stretch = minor * settings.spacing;
        const horizontalStretch = width > height * 1.3 ? stretch * 1.4 : stretch;
        // Keep sufficient chord length even when the lab compresses both axes.
        const scale = settings.radius / 100;
        const clearance = this.size + 70;
        this.rx = Math.min(roomX, Math.max(clearance, Math.min(roomX, horizontalStretch, 385) * scale));
        this.ry = Math.min(roomY, Math.max(portfolioOrbit ? 190 : clearance + 15, Math.min(roomY, stretch, 350) * scale));
        const room = Math.min(this.rx, this.ry) + Math.max(this.rx, this.ry) * 0.3;
        const motionRoom = clamp((room - this.size - 85) / 55);
        this.motionLimit = Math.max(motionRoom, clamp((Math.max(this.rx, this.ry) - 135) / 48) * 0.7);
        const inner = Math.min(this.rx - 22, this.ry - 41) - this.size / 2 - margin;
        this.core = Math.min(settings.core / 2, Math.max(22, inner), Math.max(22, height * 0.14));
        this.detail?.layout(width, height, settings, hudHeight);
    }

    advance(dt, settings, reduced) {
        this.time += dt * settings.speed;
        this.signal += dt * settings.frequency;
        if (settings.layout === "Constellation") {
            if (reduced || Math.abs(this.yawVelocity) < 0.005) this.yawVelocity = 0;
            if (reduced || Math.abs(this.pitchVelocity) < 0.005) this.pitchVelocity = 0;
            const decay = Math.exp(-settings.damping * dt);
            const step = (1 - decay) / settings.damping;
            turn(this, this.yawVelocity * step, this.pitchVelocity * step);
            this.yawVelocity *= decay;
            this.pitchVelocity *= decay;
            return;
        }
        if (reduced) this.velocity = 0;
        if (Math.abs(this.velocity) < 0.005) this.velocity = 0;
        const decay = Math.exp(-settings.damping * dt);
        this.angle += this.velocity * (1 - decay) / settings.damping;
        this.velocity *= decay;
    }

    position(settings, reduced) {
        if (settings.layout === "Constellation") {
            positionConstellation(this, settings, reduced);
            return;
        }
        const amount = reduced ? 0 : this.motionLimit;
        const float = settings.amplitude * amount;
        for (const node of this.nodes) {
            const t = this.time + node.phase;
            const a = node.anchor + this.angle + amount * settings.wobble * Math.PI / 180 * Math.sin(t * 0.71);
            const radial = float * Math.cos(t * 1.12);
            node.x = this.cx + Math.cos(a) * (this.rx + radial) + float * 0.38 * Math.sin(t);
            node.y = this.cy + Math.sin(a) * (this.ry + radial) + float * 0.38 * Math.cos(t * 0.84);
            node.scale = Math.max(44 / this.size, 1 + amount * settings.breath * 0.01 * Math.sin(t * 1.34));
        }
    }

    stopCamera() {
        this.velocity = this.yawVelocity = this.pitchVelocity = 0;
    }

    resetCamera() {
        this.angle = this.yaw = this.pitch = 0;
        this.stopCamera();
    }
}

const ramp = (p, start, end) => projectMotion.panEase(clamp((p - start) / (end - start)));
export const cameraProgress = (progress, settings) => ease[settings.easing](progress);

// Project both local coordinate systems through the selected point. Compute the
// minimum final magnification which puts even a rotated parent's nearest peer
// outside this viewport. The user's zoom then controls the approach above it.
export function project(parent, child, progress, settings) {
    const node = child.origin;
    const p = cameraProgress(progress, settings);
    const x = node.x + (child.cx - node.x) * p;
    const y = node.y + (child.cy - node.y) * p;
    const dx = Math.max(child.cx, child.width - child.cx) + 120;
    const dy = Math.max(child.cy, child.height - child.cy) + 120;
    const exit = (a, b) => 1 / Math.max(Math.abs(a - node.x) / dx, Math.abs(b - node.y) / dy);
    let far = exit(parent.cx, parent.cy);
    for (const peer of parent.nodes) {
        if (peer !== node) far = Math.max(far, exit(peer.x, peer.y));
    }
    const zoom = Math.pow(Math.max(2, far) + settings.zoom - 2, p);
    const expansion = ramp(p, settings.emerge / 100, 1) ** settings.expansion;
    const detail = ramp(p, settings.detail / 100, 1);
    return {
        node, p, x, y, zoom, expansion, detail,
        parentX: x + (parent.cx - node.x) * zoom,
        parentY: y + (parent.cy - node.y) * zoom,
        diameter: node.scale * parent.size * (1 - p) + child.core * 2 * p,
        links: 1 - ramp(p, 0.58, 1)
    };
}
