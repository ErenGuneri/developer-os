import { Level, root, clamp, project, cameraProgress } from "./network.js";
import { ParticleField } from "./ParticleField.js";
import { drawHub, drawLevel, drawConstellation } from "./render.js";
import { ConstellationCamera, facingScale } from "./Constellation.js";
import { AccentParticles } from "./AccentParticles.js";
import { bindGestures } from "./gestures.js";
import { defaults, minimumCount, setupLab } from "./lab.js";
import { MobileBootSequence } from "./MobileBootSequence.js";
import { hasStaticShowcase } from "../apps/projects/projectData.js";

const motion = matchMedia("(prefers-reduced-motion: reduce)");
let surface, canvas, ctx, host, back, skip, hud;

class MobileNetwork {
    settings = { ...defaults };
    field = new ParticleField();
    camera = new ConstellationCamera();
    accentParticles = new AccentParticles();
    travelPose = {};
    transitionSettings = {};
    current = new Level(root);
    boot = new MobileBootSequence(this.current, hud, skip);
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
        skip.onclick = () => this.finishBoot();
        window.addEventListener("keydown", event => {
            if (event.key !== "Escape" || event.repeat) return;
            if (!this.boot.active) this.back();
            else {
                event.preventDefault();
                this.finishBoot();
            }
        });
        new ResizeObserver(() => this.fit()).observe(surface);
        window.addEventListener("resize", () => this.fit());
        document.addEventListener("visibilitychange", () => {
            this.cancel();
            cancelAnimationFrame(this.frame);
            this.frame = 0;
            this.last = null;
            this.wake();
        });
        motion.addEventListener("change", () => {
            if (this.reduced && this.boot.active) this.finishBoot();
            this.wake();
        });
        this.status();
        this.fit();
    }

    enableLab() {
        setupLab(this.settings, () => {
            if (this.fittedLayout !== this.settings.layout) this.cancel();
            this.fit();
        }, () => {
            this.cancel();
            if (this.transition) {
                this.resetAfterTravel = true;
            } else {
                const level = this.current.article ? this.history.at(-1)?.parent : this.current;
                level?.resetCamera();
                this.wake();
            }
        }, this.boot.settings, () => {
            if (this.reduced) return "Replay is unavailable with reduced motion.";
            if (!this.canBoot) return "Return to a settled Constellation root to replay.";
            document.querySelector("#toggle").click();
            this.fit();
            this.startBoot();
            return "";
        });
    }

    get canBoot() {
        return !this.boot.active && !this.history.length && !this.transition && !this.pointer &&
            !this.current.yawVelocity && !this.current.pitchVelocity && this.settings.layout === "Constellation";
    }

    startBoot() {
        if (this.reduced || !this.canBoot) return false;
        this.current.resetCamera();
        this.boot.start();
        this.last = null;
        this.render();
        document.documentElement.dataset.mobileBoot = "active";
        this.wake();
        return true;
    }

    finishBoot() {
        if (!this.boot.active) return;
        const focused = this.boot.finish();
        this.current.position(this.settings, this.reduced);
        this.render();
        if (focused) this.current.nodes[0].button.focus({ preventScroll: true });
        this.wake();
    }

    get reduced() { return motion.matches; }

    get activeSettings() {
        const layout = this.transition?.layout ?? this.settings.layout;
        return layout === this.settings.layout ? this.settings :
            Object.assign(this.transitionSettings, this.settings, { layout });
    }

    fit() {
        const { accent, intensity, budget, framing } = this.settings;
        document.body.style.setProperty("--app-accent", accent);
        document.body.style.setProperty("--signal", intensity * 100 + "%");
        this.accentParticles.configure(this.settings, document.body);
        this.fittedLayout = this.settings.layout;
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
        if (!this.transition) this.current.position(this.settings, this.reduced);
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
        if (this.boot.active || this.transition || !this.current.nodes.includes(node)) return;
        const parent = this.current;
        parent.stopCamera();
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
        child.layout(this.width, this.height, this.settings, this.hudHeight);
        this.history.push({ parent, node, anchorX: node.x / this.width, anchorY: node.y / this.height });
        this.current = child;
        this.start(0, 1);
        if (child.pane) {
            this.showcase = null;
            if (child.item.visual?.showcase) this.prepareShowcase(child);
        }
    }

    async prepareShowcase(child) {
        const isStatic = hasStaticShowcase(child.item);
        this.showcase = isStatic ? null : this.creatureShowcase;
        if (!this.showcase) {
            try {
                const options = { profile: this.profile, minimumCount, wake: () => this.wake() };
                const module = isStatic ? await import("../apps/projects/StaticShowcase.js") :
                    await import("../apps/projects/CreatureShowcase.js");
                if (this.current !== child || this.transition?.direction === -1) return;
                this.showcase = isStatic ? new module.StaticShowcase(child.pane, child.item, options) :
                    (this.creatureShowcase ??= new module.CreatureShowcase(child.pane, options));
            } catch {
                // The detail can keep its original SVG when the model code is unavailable.
                return;
            }
        }
        child.detail.showcase = this.showcase;
        this.showcase.prepare();
        if (!this.transition && !child.element.inert) {
            this.showcase.context(child.item, true, child.origin.artwork);
        }
    }

    back() {
        if (!this.history.length) return;
        this.cancel();
        if (this.transition) {
            if (this.transition.direction === -1) return;
            if (this.current.pane) this.showcase?.context(this.current.item, false, this.current.origin.artwork);
            this.transition.direction = -1;
        } else if (this.current.pane) {
            const sc = this.showcase;
            if (sc?.returned) return;
            this.current.detail.stopScroll();
            this.current.element.inert = true;
            sc?.view?.stopMovement();
            if (sc) sc.returnToNetwork(() => this.start(1, -1));
            else this.start(1, -1);
        } else this.start(1, -1);
    }

    start(progress, direction) {
        const { parent, node } = this.history.at(-1);
        const child = this.current;
        this.transition = { parent, child, node, progress, direction, rate: direction, layout: this.settings.layout };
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
            if (child.pane) this.showcase?.context(child.item, true, node.artwork);
            focus = child.nodes[0]?.button ?? child.element.querySelector("h2");
        } else {
            const index = parent.nodes.indexOf(node);
            parent.element.insertBefore(node.button, parent.nodes[index + 1]?.button ?? null);
            node.button.classList.remove("hub", "return-hub");
            node.button.removeAttribute("aria-label");
            node.button.inert = false;
            node.button.style.width = node.button.style.height = "";
            child.element.remove();
            if (hasStaticShowcase(child.item)) {
                child.detail.showcase?.dispose();
                child.detail.showcase = null;
                this.showcase = this.creatureShowcase;
            }
            this.current = parent;
            this.history.pop();
            focus = node.button;
        }
        this.current.element.inert = false;
        for (const peer of this.current.nodes) peer.button.inert = false;
        if (this.resetAfterTravel) {
            this.resetAfterTravel = false;
            (this.current.article ? parent : this.current).resetCamera();
        }
        this.current.position(this.settings, this.reduced);
        this.render();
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
        const { activeSettings: settings, reduced, transition } = this;
        this.updateBackgroundCamera();
        this.field.update(this.boot.active ? Math.min(dt, 0.05) : dt, this.pointer, settings, reduced);
        if (this.boot.active) {
            this.current.advance(this.boot.advance(dt), settings, reduced);
            this.current.position(settings, reduced);
            if (reduced || this.boot.elapsed >= this.boot.settings.duration) this.finishBoot();
            return;
        }
        if (transition) {
            let step = transition.direction * dt;
            if (!reduced && settings.layout === "Constellation" && transition.rate !== transition.direction) {
                const decay = Math.exp(-24 * dt);
                const difference = transition.rate - transition.direction;
                step += difference * (1 - decay) / 24;
                transition.rate = transition.direction + difference * decay;
            }
            transition.progress = clamp(transition.progress +
                (reduced ? transition.direction : step / settings.duration));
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
                this.showcase?.update(dt);
            }
        }
    }

    updateBackgroundCamera() {
        const p = this.transition ? cameraProgress(this.transition.progress, this.settings) : 1;
        this.field.setCamera(this.history, p, this.settings.backgroundZoom);
    }

    render() {
        const { activeSettings: settings, reduced, transition, accentParticles } = this;
        // The external point cloud has its own surface. Leave the settled
        // background intact while playing the creature or scrolling credits.
        if (this.staticLeaf === this.current) return;
        this.updateBackgroundCamera();
        ctx.clearRect(0, 0, this.width, this.height);
        const boot = this.boot.active ? this.boot.sample() : null;
        this.field.draw(ctx, settings, boot && !boot.gridComplete ? boot.grid : null);
        if (settings.layout === "Constellation") {
            this.renderConstellation(settings, reduced, transition, boot);
            if (!transition && this.current.article && !this.field.moving) this.staticLeaf = this.current;
            return;
        }
        if (!transition) {
            drawLevel(ctx, this.current, settings, reduced, this.pointer?.dragging ? null : this.pointer?.node, accentParticles);
            if (this.current.article && !this.field.moving) this.staticLeaf = this.current;
            return;
        }
        const { parent, child, node, progress } = transition;
        const orbitCamera = project(parent, child, progress, settings);
        drawLevel(ctx, parent, settings, reduced, node, accentParticles, orbitCamera, true);
        drawLevel(ctx, child, settings, reduced, null, accentParticles, orbitCamera);
    }

    renderConstellation(settings, reduced, transition, boot) {
        const { camera, accentParticles, current, travelPose } = this;
        if (!transition) {
            camera.configure(current, settings, 0, null, boot);
            camera.level(current, null, boot);
            drawConstellation(ctx, current, settings, reduced, this.pointer?.dragging ? null : this.pointer?.node,
                accentParticles, camera, null, false, boot);
            return;
        }
        const { parent, child, node, progress } = transition;
        const p = cameraProgress(progress, settings);
        camera.configure(parent, settings);
        const { x, y, z } = node.world;
        camera.project(node.projection, x, y, z, 1);
        const sourceSize = Math.max(44, parent.size * facingScale(node.projection.scale));
        camera.configure(parent, settings, p, child);
        camera.level(parent);
        camera.level(child, node.world);
        travelPose.p = p;
        travelPose.detail = cameraProgress(clamp((p - settings.detail / 100) / (1 - settings.detail / 100)), settings);
        travelPose.diameter = sourceSize + (child.core * 2 - sourceSize) * p;
        travelPose.links = 1 - cameraProgress(clamp((p - 0.58) / 0.42), settings);
        drawConstellation(ctx, parent, settings, reduced, node, accentParticles, camera, travelPose, true);
        drawConstellation(ctx, child, settings, reduced, null, accentParticles, camera, travelPose);
    }

    wake() {
        if (!this.frame && !document.hidden) this.frame = requestAnimationFrame(this.tick);
    }

    tick = now => {
        this.frame = 0;
        if (document.hidden) return;
        const dt = (now - (this.last ?? now)) / 1000;
        this.update(this.boot.active ? dt : Math.min(0.05, dt));
        this.render();
        const active = this.transition || this.current.nodes.length || this.field.moving ||
            (this.current.pane && this.showcase?.view?.canDraw);
        this.last = this.reduced || !active ? null : now;
        if (this.last !== null) this.wake();
    };
}

export let network;

export function mountNetwork() {
    surface = document.querySelector("#surface");
    canvas = surface.querySelector("canvas");
    ctx = canvas.getContext("2d");
    host = surface.querySelector("#levels");
    back = document.querySelector("#back");
    skip = document.querySelector("#skip-mobile-boot");
    hud = document.querySelector("header");
    network = new MobileNetwork();
    return network;
}
