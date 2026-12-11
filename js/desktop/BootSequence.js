import { visualEasings } from "../engine/ParticleVisuals.js";

export const bootSettings = {
    holdDuration: 0,
    zoomDuration: 2.5,
    cameraEasing: "smooth",
    anchorReleaseZoom: 2,
    waveStart: 0.9, // Fraction of elapsed zoom duration, not eased zoom progress.
    propagationDuration: 0.9,
    particleDuration: 0.25,
    particleEasing: "smooth",
    revealDuration: 0.35
};

// Desktop choreography only. Camera, visual tracks and waves are updated by
// the existing workspace loop; no timers, RAF or particle simulation writes.
export class BootSequence {
    constructor({ engine, camera, launcher, branding, windowContainer, status, skipButton,
        outlines, connections, setPointerEnabled, settings = {}, enabled = true, preview = false }) {
        Object.assign(this, { engine, camera, launcher, branding, windowContainer, status,
            skipButton, outlines, connections, setPointerEnabled, enabled, preview });
        this.settings = { ...bootSettings, ...settings };
        this.document = launcher.ownerDocument;
        this.root = this.document.documentElement;
        this.motion = engine.visuals.motion;
        this.state = "idle";
        this.active = false;
        this.source = {};
        this.wave = null;
        this.onInput = event => {
            if (!this.active) return;
            if (event.type === "keydown" && event.key === "Escape") {
                event.preventDefault(); event.stopImmediatePropagation(); this.finish("skipped");
            } else if (this.skipButton.contains(event.target)) {
                return;
            } else if (event.type !== "keydown" || event.key !== "Tab") {
                event.preventDefault(); event.stopImmediatePropagation();
            }
        };
        this.onMotion = () => { if (this.active && this.motion.matches) this.finish("reduced-motion"); };
        this.onSkip = () => this.active ? this.finish("skipped") : this.start();
        skipButton.addEventListener("click", this.onSkip);
    }

    start() {
        if (this.active) return false;
        if (!this.enabled || this.motion.matches) {
            this.finish(this.enabled ? "reduced-motion" : "disabled"); return false;
        }
        // Replay is deliberately limited to a clean desktop; never close apps
        // or seize particles just to restart a decorative introduction.
        if (this.engine.particleOwners.size) {
            if (this.root.dataset.boot === "pending") this.finish("unavailable");
            return false;
        }
        this.active = true;
        this.elapsed = 0;
        this.wave = null;
        this.pool = this.engine.particles;
        this.savedFocus = this.document.activeElement;
        this.saved = {
            outlines: this.outlines.suspended, connections: this.connections.suspended,
            statusOpacity: this.status.style.opacity,
            roots: [this.launcher, this.windowContainer].map(element => ({ element, inert: element.inert }))
        };
        try {
            this.validate();
            this.setPointerEnabled(false);
            this.outlines.suspended = this.connections.suspended = true;
            this.status.style.opacity = "0";
            for (const entry of this.outlines.entries) entry.hovered = false;
            for (const item of this.saved.roots) item.element.inert = true;
            for (const type of ["click", "pointerdown", "keydown"]) this.document.addEventListener(type, this.onInput, true);
            this.motion.addEventListener("change", this.onMotion);
            const rect = this.engine.canvas.getBoundingClientRect();
            this.origin = { x: this.engine.width / 2, y: this.engine.height / 2 };
            this.items = [...this.launcher.querySelectorAll(".desktop-app"), this.branding].map(element => {
                const bounds = element.getBoundingClientRect();
                return { element, opacity: element.style.opacity, base: Number(getComputedStyle(element).opacity),
                    distance: Math.hypot(bounds.left + bounds.width / 2 - rect.left - this.origin.x,
                        bounds.top + bounds.height / 2 - rect.top - this.origin.y), progress: 0 };
            });
            for (const item of this.items) item.element.style.opacity = "0";
            this.engine.visuals.animate(undefined, { color: "#fff", brightness: 1, opacity: 1 }, { duration: 0, source: this.source });
            let nearest = null, distance = Infinity;
            for (const particle of this.engine.particles) {
                if (this.engine.particleOwners.has(particle) || particle.state !== "idle" ||
                    particle.x !== particle.homeX || particle.y !== particle.homeY) continue;
                const d = Math.hypot(particle.homeX - this.origin.x, particle.homeY - this.origin.y);
                if (d < distance) { nearest = particle; distance = d; }
            }
            if (!nearest || !this.camera.coverParticle(nearest.x, nearest.y, nearest.originalVisual.radius, { duration: 0 })) {
                throw new Error("No settled particle can cover this viewport.");
            }
            this.initialParticle = nearest;
            this.state = "hold";
            this.skipButton.textContent = "Skip Intro";
            this.skipButton.hidden = false;
            // Replace the pre-engine white background only after a real white
            // Canvas frame exists. No normal-grid frame is rendered first.
            this.engine.render();
            this.root.dataset.boot = "active";
            if (this.settings.holdDuration === 0) this.beginZoom();
            return true;
        } catch (error) {
            this.error = error;
            this.finish("failed");
            return false;
        }
    }

    validate() {
        const s = this.settings;
        if (![s.holdDuration, s.zoomDuration, s.propagationDuration, s.particleDuration, s.revealDuration]
            .every(value => Number.isFinite(value) && value >= 0) ||
            !Number.isFinite(s.waveStart) || s.waveStart < 0 || s.waveStart > 1 ||
            !Number.isFinite(s.anchorReleaseZoom) || s.anchorReleaseZoom <= 1 ||
            !(typeof s.cameraEasing === "function" || visualEasings[s.cameraEasing]) ||
            !(typeof s.particleEasing === "function" || visualEasings[s.particleEasing])) throw new RangeError("Invalid boot settings.");
    }

    beginZoom() {
        this.state = "zoom";
        this.zoomElapsed = 0;
        this.anchoring = true;
        this.camera.animateTo({ zoom: 1 }, { duration: this.settings.zoomDuration, easing: this.settings.cameraEasing });
    }

    updateZoomAnchor() {
        if (!this.anchoring) return;
        const camera = this.camera;
        if (!camera.transition) {
            this.anchoring = false;
            camera.reset({ duration: 0 });
            return;
        }
        const particle = this.initialParticle;
        const release = this.settings.anchorReleaseZoom;
        const progress = Math.max(0, Math.min(1, (release - camera.zoom) / (release - 1)));
        const blend = visualEasings.smooth(progress);
        // Desired screen offset is (particle - viewport center) * blend.
        // Divide by zoom when solving camera position, never amplify a tiny
        // world-space center offset while pulling away from the white dot.
        camera.x = particle.homeX - (particle.homeX - this.origin.x) * blend / camera.zoom;
        camera.y = particle.homeY - (particle.homeY - this.origin.y) * blend / camera.zoom;
    }

    update(deltaTime) {
        if (!this.active) return;
        if (this.motion.matches) { this.finish("reduced-motion"); return; }
        if (this.pool !== this.engine.particles) { this.finish("resize"); return; }
        try {
            const dt = Number.isFinite(deltaTime) ? Math.max(0, deltaTime) : 0;
            this.elapsed += dt;
            if (this.state === "hold") {
                if (this.elapsed >= this.settings.holdDuration) this.beginZoom();
                return;
            }
            this.zoomElapsed += dt;
            this.updateZoomAnchor();
            if (this.wave) this.waveTime += dt;
            if (!this.wave && this.zoomElapsed >= this.settings.zoomDuration * this.settings.waveStart) {
                this.wave = this.engine.waves.start({ origin: this.origin, mode: "reset", direction: "outward",
                    propagationDuration: this.settings.propagationDuration, duration: this.settings.particleDuration,
                    easing: this.settings.particleEasing });
                this.state = "reveal";
                this.waveTime = 0;
            }
            if (!this.wave) return;
            let revealed = true;
            for (const item of this.items) {
                if (item.progress === 1) continue;
                const distance = Math.min(item.distance, this.wave.front.maxRadius);
                const arrival = this.wave.maxDistance ? distance / this.wave.maxDistance * this.wave.propagationDuration : 0;
                // Wave elapsed stops at particle completion; UI local fades
                // may finish slightly later. This clock starts with that wave.
                const time = this.wave.front.radius < distance ? -1 : this.waveTime - arrival;
                const progress = time < 0 ? 0 : this.settings.revealDuration ? Math.min(1, time / this.settings.revealDuration) : 1;
                item.progress = progress;
                item.element.style.opacity = String(item.base * visualEasings.smooth(progress));
                if (progress < 1) revealed = false;
            }
            if (this.wave.done && this.camera.isIdentity && !this.camera.transition && revealed) this.finish("completed");
        } catch (error) { this.error = error; this.finish("failed"); }
    }

    resize() { if (this.active) this.finish("resize"); }

    finish(reason = "skipped") {
        const wasActive = this.active;
        this.active = false;
        this.anchoring = false;
        this.state = "complete";
        this.reason = reason;
        this.camera.reset({ duration: 0 });
        this.engine.visuals.batch(() => {
            this.wave?.cancel();
            const restore = { restore: true, originals: true, duration: 0 };
            if (this.wave) this.engine.visuals.cancelSource(this.wave.source, restore);
            this.engine.visuals.cancelSource(this.source, restore);
        });
        this.wave = null;
        this.initialParticle = null;
        this.pool = null;
        if (wasActive && reason !== "failed") this.engine.render();
        for (const item of this.items ?? []) item.element.style.opacity = item.opacity;
        this.items = null;
        if (this.saved) {
            this.status.style.opacity = this.saved.statusOpacity;
            for (const item of this.saved.roots) item.element.inert = item.inert;
            this.outlines.suspended = this.saved.outlines;
            this.connections.suspended = this.saved.connections;
            this.saved = null;
        }
        this.outlines.dirty = true;
        this.root.removeAttribute("data-boot");
        this.skipButton.hidden = !this.preview;
        this.skipButton.textContent = this.preview ? "Replay Intro" : "Skip Intro";
        for (const type of ["click", "pointerdown", "keydown"]) this.document.removeEventListener(type, this.onInput, true);
        this.motion.removeEventListener("change", this.onMotion);
        this.setPointerEnabled(true);
        if (wasActive && this.document.activeElement === this.skipButton && !this.preview) {
            const target = this.savedFocus?.isConnected && this.savedFocus !== this.document.body
                ? this.savedFocus : this.launcher.querySelector("button");
            target?.focus({ preventScroll: true });
        }
        this.savedFocus = null;
        this.document.dispatchEvent(new CustomEvent("bootcomplete", { detail: { reason } }));
    }

    destroy() {
        if (this.active) this.finish("skipped");
        this.skipButton.removeEventListener("click", this.onSkip);
    }
}
