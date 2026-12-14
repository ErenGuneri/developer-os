import { mountProjectVisual } from "../apps/projects/projectVisuals.js";
import { projects } from "../apps/projects/projectData.js";
import { projectMotion } from "../apps/projects/projectMotionSettings.js";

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

function makeNode(item, index, count) {
    const button = document.createElement("button");
    button.className = "node";
    button.dataset.id = item.id;
    let artwork;
    if (item.symbol) {
        button.classList.add("project");
        artwork = mountProjectVisual(button, item, "node");
    } else {
        artwork = document.createElement("img");
        artwork.src = new URL(`../../assets/icons/${item.id}.svg`, import.meta.url);
        artwork.alt = "";
        button.append(artwork);
    }
    const label = document.createElement("span");
    label.textContent = item.title;
    button.append(label);
    return { item, button, artwork, anchor: index * tau / count - Math.PI / 2,
        phase: index * 2.39996 + count, x: 0, y: 0, scale: 1 };
}

export class Level {
    constructor(item, origin = null) {
        this.origin = origin;
        this.hub = origin?.button ?? document.createElement("div");
        if (!origin) {
            this.hub.className = "node hub";
            mountProjectVisual(this.hub, { symbol: "index" }, "hub");
        }
        this.item = item;
        this.time = this.angle = this.velocity = this.signal = 0;
        this.element = document.createElement("div");
        this.element.className = "level";
        if (!origin) this.element.append(this.hub);
        this.element.setAttribute("role", "group");
        this.element.setAttribute("aria-label", item.title);
        this.nodes = (item.children ?? []).map((child, i, list) => makeNode(child, i, list.length));
        if (this.nodes.length) {
            for (const node of this.nodes) this.element.append(node.button);
        } else {
            const article = document.createElement("article");
            article.className = "leaf";
            const title = document.createElement("h2");
            title.tabIndex = -1;
            title.textContent = item.title;
            article.append(title);
            this.article = article;
            if (item.visual?.showcase === "creatures") {
                this.pane = document.createElement("div");
                this.pane.className = "model-pane";
                this.element.append(this.pane);
                article.tabIndex = 0;
                article.setAttribute("aria-label", item.title + " credits");
                const heading = document.createElement("h3");
                heading.textContent = "Credits";
                article.append(heading);
                for (const credit of item.credits) {
                    const text = document.createElement("p");
                    text.textContent = credit.text;
                    article.append(text);
                    for (const link of credit.links ?? []) {
                        const anchor = document.createElement("a");
                        anchor.textContent = link.label;
                        anchor.href = link.url;
                        article.append(anchor);
                    }
                }
            } else {
                const summary = document.createElement("p");
                summary.textContent = item.description ?? "Application preview pending.";
                article.append(summary);
            }
            this.element.append(article);
        }
    }

    layout(width, height, settings) {
        this.width = width;
        this.height = height;
        this.cx = width / 2;
        this.cy = height / 2 - (this.nodes.length ? 13 : Math.min(46, height * 0.1));
        this.size = Math.min(settings.node, Math.max(46, height * 0.15), Math.max(46, width * 0.18));
        this.element.style.setProperty("--size", this.size + "px");
        const margin = settings.amplitude * 1.4 + 5;
        const roomX = Math.max(1, this.cx - (this.item.id === "projects" ? 58 : 49) - margin);
        const roomY = Math.max(1, this.cy - this.size / 2 - margin - 4);
        const minor = Math.min(roomX, roomY, 265);
        const stretch = minor * settings.spacing;
        // Keep sufficient chord length even when the lab compresses both axes.
        const scale = settings.radius / 100;
        const clearance = this.size + 70;
        this.rx = Math.min(roomX, Math.max(clearance, Math.min(roomX, stretch, 385) * scale));
        this.ry = Math.min(roomY, Math.max(clearance + 15, Math.min(roomY, stretch, 350) * scale));
        const room = Math.min(this.rx, this.ry) + Math.max(this.rx, this.ry) * 0.3;
        const motionRoom = clamp((room - this.size - 85) / 55);
        this.motionLimit = Math.max(motionRoom, clamp((Math.max(this.rx, this.ry) - 135) / 48) * 0.7);
        const inner = Math.min(this.rx - 22, this.ry - 39) - this.size / 2 - margin;
        this.core = Math.min(settings.core / 2, Math.max(21, inner), height * 0.14);
        if (this.pane) {
            const side = width > height * 1.3 && width >= 500;
            const w = Math.round(side ? width * 0.54 : width);
            const h = Math.round(side ? height : height * 0.58);
            this.cx = w / 2;
            this.cy = h / 2;
            this.core = Math.min(165, Math.min(w, h) * 0.39);
            Object.assign(this.pane.style, { width: w + "px", height: h + "px" });
            this.article.style.inset = side ? `12% 4% 12% ${w}px` : `${h}px 5% 0`;
        }
    }

    advance(dt, settings, reduced) {
        this.time += dt * settings.speed;
        this.signal += dt * settings.frequency;
        if (reduced) this.velocity = 0;
        if (Math.abs(this.velocity) < 0.005) this.velocity = 0;
        const decay = Math.exp(-settings.damping * dt);
        this.angle += this.velocity * (1 - decay) / settings.damping;
        this.velocity *= decay;
    }

    position(settings, reduced) {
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
}

const ramp = (p, start, end) => projectMotion.panEase(clamp((p - start) / (end - start)));

// Project both local coordinate systems through the selected point. Compute the
// minimum final magnification which puts even a rotated parent's nearest peer
// outside this viewport. The user's zoom then controls the approach above it.
export function project(parent, child, progress, settings) {
    const node = child.origin;
    const p = ease[settings.easing](progress);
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
