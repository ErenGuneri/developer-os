// One demand-driven standalone RAF shared by all local previews. OS instances
// are externally driven and never join this scheduler.
export const localParticleScheduler = {
    views: new Set(), frameId: null, last: null,
    add(view) {
        if (!this.views.size) { this.onVisibility = () => this.wake(); document.addEventListener("visibilitychange", this.onVisibility); }
        this.views.add(view); this.wake();
    },
    remove(view) {
        this.views.delete(view);
        if (!this.views.size) {
            cancelAnimationFrame(this.frameId); this.frameId = this.last = null;
            document.removeEventListener("visibilitychange", this.onVisibility);
        }
    },
    wake() {
        if (this.frameId !== null || document.hidden || !this.views.size) return;
        this.frameId = requestAnimationFrame(time => {
            this.frameId = null;
            const dt = Math.min(0.05, (time - (this.last ?? time)) / 1000); this.last = time;
            let busy = false;
            for (const view of this.views) { view.update(dt); view.render(); busy ||= view.needsFrame; }
            if (busy) this.wake(); else this.last = null;
        });
    }
};
