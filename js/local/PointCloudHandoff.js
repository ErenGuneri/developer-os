import { LocalParticleCanvas, localParticleLimit } from "./LocalParticleCanvas.js";
import { proceduralShape } from "./ShapeSources.js";
import { localParticleScheduler } from "./LocalParticleScheduler.js";

// Standalone study. Perform one 2D Orbit morph to a frozen projection; rotation
// then runs directly from the independent 3D model.
export class PointCloudHandoff {
    constructor(cloud) { this.cloud = cloud; }

    start() {
        this.cancel();
        const cloud = this.cloud;
        if (!cloud.canDraw || !cloud.width || !cloud.height) return false;
        cloud.stopMovement();
        const shape = cloud.snapshot();
        if (!shape.points.length) return false;
        if (shape.points.length > localParticleLimit) {
            const projected = shape.points;
            shape.points = Array.from({ length: localParticleLimit }, (_, i) =>
                projected[Math.floor(i * projected.length / localParticleLimit)]);
        }
        const canvas = document.createElement("canvas");
        canvas.className = "point-cloud-canvas cloud-handoff";
        canvas.setAttribute("aria-hidden", "true");
        cloud.canvas.after(canvas);
        this.view = new LocalParticleCanvas(canvas, {
            external: true, count: Math.max(8, shape.points.length), density: 1, padding: 0, background: null,
            radius: cloud.settings.radius, baseColor: cloud.settings.baseColor, accentColor: cloud.settings.accentColor,
            opacity: cloud.settings.opacity, glowIntensity: cloud.settings.glowIntensity, glowRadius: cloud.settings.glowRadius
        });
        this.shape = shape;
        this.phase = "symbol";
        this.elapsed = 0;
        this.width = cloud.width; this.height = cloud.height;
        cloud.motionPaused = true;
        cloud.setPresentationHidden(true);
        this.view.form(proceduralShape("diamond", Math.max(8, shape.points.length)));
        localParticleScheduler.add(this);
        return true;
    }

    get needsFrame() { return !!this.view && this.cloud.canDraw && this.view.intersecting; }
    update(dt) {
        if (!this.view || document.hidden) return;
        if (!this.cloud.canDraw || this.cloud.width !== this.width || this.cloud.height !== this.height) { this.cancel(); return; }
        const view = this.view;
        if (!view.intersecting) return;
        view.update(dt);
        if (view.moving.size || view.choreography.transition || view.visuals.active.size) return;
        this.elapsed += dt;
        if (this.phase === "symbol" && (view.motion.matches || this.elapsed > 0.15)) {
            this.phase = "morph";
            view.morph(this.shape);
        } else if (this.phase === "morph") {
            this.phase = "blend";
            this.elapsed = 0;
            this.cloud.setPresentationHidden(false);
        } else if (this.phase === "blend") {
            const mix = view.motion.matches ? 1 : Math.min(1, this.elapsed / 0.14);
            view.canvas.style.opacity = 1 - mix;
            if (mix === 1) this.cancel();
        }
    }
    render() { this.view?.render(); }
    cancel() {
        if (!this.view) return;
        localParticleScheduler.remove(this);
        this.view.dispose();
        this.view.canvas.remove();
        this.view = this.shape = null;
        this.cloud.setPresentationHidden(false);
        this.cloud.motionPaused = false;
        this.cloud.invalidate();
    }
}
