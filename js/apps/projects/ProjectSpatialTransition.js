import { applyArtworkPose } from "./projectVisuals.js";
import { projectMotion } from "./projectMotionSettings.js";

const neutralPose = { angle: 0, scale: 1, brightness: 1 };
const clamp = value => Math.max(0, Math.min(1, value));
const mix = (from, to, amount) => from + (to - from) * amount;
const fields = ["x", "y", "size", "angle", "scale", "brightness"];

// Cache the two anchors in CSS pixels. Camera translation and scale affect both equally.
function localBox(anchor, root, bounds) {
    const rect = anchor.getBoundingClientRect();
    const sx = root.offsetWidth / bounds.width;
    const sy = root.offsetHeight / bounds.height;
    return { x: (rect.left - bounds.left) * sx, y: (rect.top - bounds.top) * sy, size: rect.width * sx };
}

export class ProjectSpatialTransition {
    constructor(workspace, detail, { trackLink, onFinish }) {
        this.workspace = workspace;
        this.detail = detail;
        this.onFinish = onFinish;
        this.trackLink = trackLink;
        this.overlay = document.createElement("div");
        this.overlay.className = "projects-flight";
        this.overlay.setAttribute("aria-hidden", "true");
        this.overlay.inert = true;
        this.overlay.hidden = true;
        this.carrier = document.createElement("div");
        this.overlay.append(this.carrier);
        workspace.append(this.overlay);
        this.progress = 0;
        this.box = {};
        this.resizeObserver = new ResizeObserver(() => this.retarget());
    }

    get active() { return !this.overlay.hidden; }

    place(node, atHero) {
        if (this.node && this.node !== node) this.park(this.node);
        this.node = node;
        this.overlay.hidden = true;
        this.resizeObserver.disconnect();
        this.moveLink = null;
        this.progress = atHero ? 1 : 0;
        if (atHero) {
            this.detail.hero.append(node.artwork);
            applyArtworkPose(node.artwork, neutralPose);
        } else {
            this.park(node);
        }
        this.workspace.style.removeProperty("--projects-network-alpha");
        this.workspace.style.removeProperty("--projects-detail-alpha");
    }

    park(node) {
        node.symbol.append(node.artwork);
        applyArtworkPose(node.artwork, node);
    }

    start(node, forward, detailScroll) {
        const alreadyActive = this.active;
        if (!alreadyActive) {
            this.node = node;
            this.detailScroll = detailScroll;
            this.progress = forward ? 0 : 1;
            const bounds = this.workspace.getBoundingClientRect();
            if (!bounds.width || !bounds.height) return false;
            this.box = forward ? this.nodeBox(bounds) : this.heroBox(bounds);
            this.carrier.append(node.artwork);
            this.overlay.hidden = false;
            this.resizeObserver.observe(this.workspace);
            this.resizeObserver.observe(this.detail.hero);
        }
        this.goal = forward ? 1 : 0;
        this.retarget();
        this.paint();
        return true;
    }

    nodeBox(bounds) {
        const { symbol, angle, scale, brightness } = this.node;
        return { ...localBox(symbol, this.workspace, bounds), angle, scale, brightness };
    }

    heroBox(bounds) {
        const box = localBox(this.detail.hero, this.workspace, bounds);
        box.y += this.detail.element.scrollTop;
        return { ...box, ...neutralPose };
    }

    retarget() {
        if (!this.active) return;
        const bounds = this.workspace.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        this.from = { ...this.box };
        this.to = this.goal ? this.heroBox(bounds) : this.nodeBox(bounds);
        this.segmentStart = projectMotion.travelEase(this.progress);
        this.maxScroll = this.detail.element.scrollHeight - this.detail.element.clientHeight;
        this.lastScroll = null;
        this.moveLink = this.trackLink(this.node, this.workspace, bounds);
    }

    paint() {
        const p = this.progress;
        const body = projectMotion.travelEase(clamp((p - projectMotion.detailRevealStart) / (1 - projectMotion.detailRevealStart)));
        const scroll = Math.round(Math.min(this.maxScroll ?? 0, this.detailScroll * body));
        if (this.lastScroll !== scroll) {
            this.detail.element.scrollTop = scroll;
            this.lastScroll = scroll;
        }
        this.workspace.style.setProperty("--projects-detail-alpha", body);
        const networkAlpha = 1 - projectMotion.travelEase(clamp(p / projectMotion.networkFadeEnd));
        this.workspace.style.setProperty("--projects-network-alpha", networkAlpha);
        // Scroll follows the detail reveal, and must have zero influence at the network anchor.
        const y = this.box.y - scroll;
        this.carrier.style.transform = `translate(${this.box.x}px, ${y}px) scale(${this.box.size})`;
        applyArtworkPose(this.node.artwork, this.box);
        if (networkAlpha > 0) this.moveLink?.(this.box.x + this.box.size / 2, y + this.box.size / 2);
    }

    update(dt, reduced) {
        if (!this.active) return;
        if (!this.to || reduced) {
            this.onFinish(this.goal === 1);
            return;
        }
        const step = dt / projectMotion.transitionDuration;
        this.progress = clamp(this.progress + (this.goal === 1 ? step : -step));
        const eased = projectMotion.travelEase(this.progress);
        const span = this.goal - this.segmentStart;
        const t = span === 0 ? 1 : clamp((eased - this.segmentStart) / span);
        for (const field of fields) this.box[field] = mix(this.from[field], this.to[field], t);
        this.paint();
        if (this.progress === this.goal) this.onFinish(this.goal === 1);
    }
}
