import { projects } from "../apps/projects/projectData.js";
import { projectMotion } from "../apps/projects/projectMotionSettings.js";

// Importing desktop/applications.js also loads the desktop Projects UI. Keep the
// experimental root independent and share only the icon files and project records.
const symbols = {
    orbit: '<circle cx="12" cy="12" r="6"/><ellipse cx="12" cy="12" rx="11" ry="3" transform="rotate(-32 12 12)"/>',
    pair: '<path d="M2 12l7-8 7 8-7 8zM8 12l7-8 7 8-7 8z"/>',
    lattice: '<path d="M12 2l10 10-10 10L2 12zM12 7l5 5-5 5-5-5z"/>'
};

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
    button.classList.toggle("highlight", index === 0);
    if (item.symbol) {
        button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24">${symbols[item.symbol]}</svg>`;
    } else {
        const image = document.createElement("img");
        image.src = new URL(`../../assets/icons/${item.id}.svg`, import.meta.url);
        image.alt = "";
        button.append(image);
    }
    const label = document.createElement("span");
    label.textContent = item.title;
    button.append(label);
    return { item, button, anchor: index * tau / count - Math.PI / 2,
        phase: index * 2.39996 + count, x: 0, y: 0, scale: 1 };
}

export class Level {
    constructor(item) {
        this.item = item;
        this.time = this.angle = this.velocity = this.signal = 0;
        this.element = document.createElement("div");
        this.element.className = "level";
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
            const summary = document.createElement("p");
            summary.textContent = item.description ?? "Application preview pending.";
            article.append(title, summary);
            this.element.append(article);
        }
    }

    layout(width, height, settings) {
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

// A single reversible clock drives both the old world and the emerging child.
// The child origin always coincides with the projected parent button.
export function project(child, selected, progress, settings) {
    const p = ease[settings.easing](progress);
    const scale = Math.exp(Math.log(settings.zoom) * p);
    const x = selected.x + (child.cx - selected.x) * p;
    const y = selected.y + (child.cy - selected.y) * p;
    const reveal = projectMotion.panEase(clamp((p - 0.38) / 0.62));
    return { scale, x, y, alpha: 1 - reveal, childScale: scale / settings.zoom, reveal };
}
