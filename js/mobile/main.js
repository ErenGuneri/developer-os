import { Level, root, clamp, project } from "./network.js";
import { ParticleField } from "./ParticleField.js";
import { drawLevel } from "./render.js";
import { bindGestures } from "./gestures.js";
import { defaults, setupLab } from "./lab.js";

const surface = document.querySelector("#surface");
const canvas = surface.querySelector("canvas");
const ctx = canvas.getContext("2d");
const host = surface.querySelector("#levels");
const back = document.querySelector("#back");
const motion = matchMedia("(prefers-reduced-motion: reduce)");

class MobileNetwork {
    settings = { ...defaults };
    field = new ParticleField();
    current = new Level(root);
    history = [];
    pointer = null;
    transition = null;
    frame = 0;
    last = null;

    constructor() {
        host.append(this.current.element);
        this.cancel = bindGestures(surface, this);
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
        const width = surface.clientWidth, height = surface.clientHeight;
        if (width !== this.width || height !== this.height) this.cancel();
        this.width = width;
        this.height = height;
        const dpr = Math.min(devicePixelRatio, this.settings.dpr, Math.sqrt(1800000 / (width * height)));
        const w = Math.round(width * dpr), h = Math.round(height * dpr);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
            ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
        }
        this.field.fit(width, height, this.settings.grid);
        for (const { parent } of this.history) parent.layout(width, height, this.settings);
        this.current.layout(width, height, this.settings);
        this.wake();
    }

    status() {
        const { nodes, item } = this.current;
        back.hidden = !this.transition && !this.history.length;
        document.querySelector("#location").textContent = item.title;
        document.querySelector("#count").textContent = nodes.length ? String(nodes.length).padStart(2, "0") + " nodes" : "";
        document.querySelector("#hint").classList.toggle("quiet", !nodes.length);
        surface.toggleAttribute("data-leaf", !nodes.length && !this.transition);
    }

    enter(node) {
        if (this.transition || !this.current.nodes.includes(node)) return;
        const parent = this.current;
        parent.velocity = 0;
        const child = new Level(node.item);
        child.layout(this.width, this.height, this.settings);
        this.history.push({ parent, node });
        this.current = child;
        this.start(0, 1);
    }

    back() {
        if (!this.history.length) return;
        this.cancel();
        if (this.transition) this.transition.direction = -1;
        else this.start(1, -1);
    }

    start(progress, direction) {
        const { parent, node } = this.history.at(-1);
        const child = this.current;
        this.transition = { parent, child, node, progress, direction };
        parent.element.inert = child.element.inert = true;
        if (direction === 1) {
            child.element.style.opacity = 0;
            host.append(child.element);
        } else {
            parent.element.style.opacity = 0;
            host.prepend(parent.element);
        }
        back.hidden = false;
        surface.removeAttribute("data-leaf");
        this.wake();
    }

    finish() {
        const { direction, node, parent, child } = this.transition;
        this.transition = null;
        let focus;
        if (direction === 1) {
            parent.element.remove();
            focus = child.nodes[0]?.button ?? child.element.querySelector("h2");
        } else {
            child.element.remove();
            this.current = parent;
            this.history.pop();
            focus = node.button;
        }
        this.current.element.inert = false;
        this.status();
        focus.focus({ preventScroll: true });
    }

    update(dt) {
        const { settings, reduced, transition } = this;
        this.field.update(dt, this.pointer, settings, reduced);
        if (transition) {
            transition.progress = clamp(transition.progress +
                transition.direction * (reduced ? 1 : dt / settings.duration));
            transition.parent.position(settings, reduced);
            transition.child.position(settings, reduced);
            if (transition.progress === (transition.direction === 1 ? 1 : 0)) this.finish();
        } else {
            this.current.advance(reduced ? 0 : dt, settings, reduced);
            this.current.position(settings, reduced);
        }
    }

    render() {
        const { settings, reduced, transition } = this;
        ctx.clearRect(0, 0, this.width, this.height);
        this.field.draw(ctx, settings);
        if (!transition) {
            drawLevel(ctx, this.current, settings, reduced, this.pointer?.dragging ? null : this.pointer?.node);
            return;
        }
        const { parent, child, node, progress } = transition;
        const { x, y, alpha, scale, reveal, childScale } = project(child, node, progress, settings);
        drawLevel(ctx, parent, settings, reduced, node, alpha, scale, x - node.x * scale, y - node.y * scale);
        drawLevel(ctx, child, settings, reduced, null, reveal, childScale, x - child.cx * childScale, y - child.cy * childScale);
    }

    wake() {
        if (!this.frame && !document.hidden) this.frame = requestAnimationFrame(this.tick);
    }

    tick = now => {
        this.frame = 0;
        if (document.hidden) return;
        this.update(Math.min(0.05, (now - (this.last ?? now)) / 1000));
        this.render();
        this.last = this.reduced ? null : now;
        if (!this.reduced) this.wake();
    };
}

export const network = new MobileNetwork();
