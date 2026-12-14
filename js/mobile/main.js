import { Level, root, clamp, project, cameraProgress } from "./network.js";
import { CreatureShowcase } from "../apps/projects/CreatureShowcase.js";
import { ParticleField } from "./ParticleField.js";
import { drawHub, drawLevel } from "./render.js";
import { bindGestures } from "./gestures.js";
import { defaults, minimumCount, setupLab } from "./lab.js";

const surface = document.querySelector("#surface");
const canvas = surface.querySelector("canvas");
const ctx = canvas.getContext("2d");
const host = surface.querySelector("#levels");
const back = document.querySelector("#back");
const hud = document.querySelector("header");
const motion = matchMedia("(prefers-reduced-motion: reduce)");

class MobileNetwork {
    settings = { ...defaults };
    field = new ParticleField();
    current = new Level(root);
    profile = { quality: "balanced" };
    history = [];
    pointer = null;
    transition = null;
    frame = 0;
    last = null;

    constructor() {
        host.append(this.current.element);
        const cancelOrbit = bindGestures(surface, this);
        this.cancel = () => {
            cancelOrbit();
            this.current.detail?.cancelGesture();
        };
        back.onclick = () => this.back();
        window.addEventListener("keydown", event => {
            if (event.key === "Escape" && !event.repeat) this.back();
        });
        setupLab(this.settings, () => this.fit());
        new ResizeObserver(() => this.fit()).observe(surface);
        window.addEventListener("resize", () => this.fit());
        document.addEventListener("visibilitychange", () => {
            this.cancel();
            cancelAnimationFrame(this.frame);
            this.frame = 0;
            this.last = null;
            this.wake();
        });
        motion.addEventListener("change", () => this.wake());
        this.status();
        this.fit();
    }

    get reduced() { return motion.matches; }

    fit() {
        const { accent, intensity, budget, framing } = this.settings;
        document.body.style.setProperty("--app-accent", accent);
        document.body.style.setProperty("--signal", intensity * 100 + "%");
        Object.assign(this.profile, { count: budget, zoom: framing });
        const width = surface.clientWidth, height = surface.clientHeight;
        const hudHeight = hud.offsetTop + hud.offsetHeight + 4;
        if (width !== this.width || height !== this.height) this.cancel();
        this.width = width;
        this.height = height;
        this.hudHeight = hudHeight;
        const dpr = Math.min(devicePixelRatio, this.settings.dpr, Math.sqrt(1800000 / (width * height)));
        const w = Math.round(width * dpr), h = Math.round(height * dpr);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
            ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
        }
        this.field.fit(width, height, this.settings.grid);
        for (const { parent } of this.history) parent.layout(width, height, this.settings, hudHeight);
        this.current.layout(width, height, this.settings, hudHeight);
        this.staticLeaf = null;
        // Reposition the SVG before the next handoff reads its screen anchors.
        if (!this.transition && this.current.pane) this.render();
        this.wake();
    }

    status() {
        const leaf = !!this.current.article && !this.transition;
        back.hidden = !leaf;
        surface.toggleAttribute("data-leaf", leaf);
    }

    enter(node) {
        if (this.transition || !this.current.nodes.includes(node)) return;
        const parent = this.current;
        parent.velocity = 0;
        const child = node.branch ??= new Level(node.item, node, () => this.wake());
        // Move ownership of the exact same button, label and SVG. Only the
        // two adjacent branches are mounted while the camera travels.
        child.element.prepend(node.button);
        node.button.classList.add("hub");
        node.button.inert = !child.nodes.length;
        if (child.nodes.length) {
            node.button.classList.add("return-hub");
            node.button.setAttribute("aria-label", `Back to ${parent.item.title}`);
        }
        if (child.pane) {
            this.showcase ??= new CreatureShowcase(child.pane, {
                profile: this.profile, minimumCount,
                wake: () => this.wake()
            });
            child.detail.showcase = this.showcase;
            this.showcase.prepare();
        }
        child.layout(this.width, this.height, this.settings, this.hudHeight);
        this.history.push({ parent, node, anchorX: node.x / this.width, anchorY: node.y / this.height });
        this.current = child;
        this.start(0, 1);
    }

    back() {
        if (!this.history.length) return;
        this.cancel();
        if (this.transition) {
            if (this.transition.direction === -1) return;
            if (this.current.pane) this.showcase.context(this.current.item, false, this.current.origin.artwork);
            this.transition.direction = -1;
        } else if (this.current.pane) {
            const sc = this.showcase;
            if (sc.returned) return;
            this.current.detail.stopScroll();
            this.current.element.inert = true;
            sc.view?.stopMovement();
            sc.returnToNetwork(() => this.start(1, -1));
        } else this.start(1, -1);
    }

    start(progress, direction) {
        const { parent, node } = this.history.at(-1);
        const child = this.current;
        this.transition = { parent, child, node, progress, direction };
        this.staticLeaf = null;
        parent.element.inert = true;
        child.element.inert = !child.nodes.length;
        for (const peer of child.nodes) peer.button.inert = true;
        if (direction === 1) {
            host.append(child.element);
            child.detail?.open();
        } else {
            host.prepend(parent.element);
        }
        this.status();
        parent.position(this.settings, this.reduced);
        child.position(this.settings, this.reduced);
        this.render();
        this.wake();
    }

    finish() {
        const { direction, node, parent, child } = this.transition;
        this.transition = null;
        let focus;
        if (direction === 1) {
            parent.element.remove();
            if (child.pane) this.showcase.context(child.item, true, node.artwork);
            focus = child.nodes[0]?.button ?? child.element.querySelector("h2");
        } else {
            const index = parent.nodes.indexOf(node);
            parent.element.insertBefore(node.button, parent.nodes[index + 1]?.button ?? null);
            node.button.classList.remove("hub", "return-hub");
            node.button.removeAttribute("aria-label");
            node.button.inert = false;
            node.button.style.width = node.button.style.height = "";
            child.element.remove();
            this.current = parent;
            this.history.pop();
            focus = node.button;
        }
        this.current.element.inert = false;
        for (const peer of this.current.nodes) peer.button.inert = false;
        this.status();
        // Give the handoff a fully laid-out SVG anchor even on an instant
        // reduced-motion entry with an already prepared presentation.
        if (this.current.pane) this.wake();
        focus.focus({ preventScroll: true });
    }

    ripple(x, y) {
        if (this.reduced) return;
        this.field.ripple(x, y);
        this.staticLeaf = null;
        this.wake();
    }

    update(dt) {
        const { settings, reduced, transition } = this;
        this.updateBackgroundCamera();
        this.field.update(dt, this.pointer, settings, reduced);
        if (transition) {
            transition.progress = clamp(transition.progress +
                transition.direction * (reduced ? 1 : dt / settings.duration));
            transition.parent.position(settings, reduced);
            transition.child.position(settings, reduced);
            if (transition.progress === (transition.direction === 1 ? 1 : 0)) this.finish();
        } else {
            if (this.current.nodes.length) {
                this.current.advance(reduced ? 0 : dt, settings, reduced);
                this.current.position(settings, reduced);
            }
            if (this.current.pane) {
                if (this.current.detail.update(reduced)) drawHub(this.current);
                this.showcase.update(dt);
            }
        }
    }

    updateBackgroundCamera() {
        const p = this.transition ? cameraProgress(this.transition.progress, this.settings) : 1;
        this.field.setCamera(this.history, p, this.settings.backgroundZoom);
    }

    render() {
        const { settings, reduced, transition } = this;
        // The external point cloud has its own surface. Leave the settled
        // background intact while playing the creature or scrolling credits.
        if (this.staticLeaf === this.current) return;
        this.updateBackgroundCamera();
        ctx.clearRect(0, 0, this.width, this.height);
        if (!transition) {
            this.field.draw(ctx, settings);
            drawLevel(ctx, this.current, settings, reduced, this.pointer?.dragging ? null : this.pointer?.node);
            if (this.current.article && !this.field.moving) this.staticLeaf = this.current;
            return;
        }
        const { parent, child, node, progress } = transition;
        const camera = project(parent, child, progress, settings);
        this.field.draw(ctx, settings);
        drawLevel(ctx, parent, settings, reduced, node, camera, true);
        drawLevel(ctx, child, settings, reduced, null, camera);
    }

    wake() {
        if (!this.frame && !document.hidden) this.frame = requestAnimationFrame(this.tick);
    }

    tick = now => {
        this.frame = 0;
        if (document.hidden) return;
        this.update(Math.min(0.05, (now - (this.last ?? now)) / 1000));
        this.render();
        const active = this.transition || this.current.nodes.length || this.field.moving ||
            (this.current.pane && this.showcase.view?.canDraw);
        this.last = this.reduced || !active ? null : now;
        if (this.last !== null) this.wake();
    };
}

export const network = new MobileNetwork();
