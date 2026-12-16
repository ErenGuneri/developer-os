import { CreatureShowcase } from "./CreatureShowcase.js";

const fullscreenDensityTiers = [
    { shortEdge: 640, count: 10000 },
    { shortEdge: 925, count: 12000 }
];
const densityHysteresis = 12;

export class StaticShowcase extends CreatureShowcase {
    constructor(host, project, options) {
        const config = project.visual.showcase;
        const keys = config.models.map(model => model.id);
        if (!keys.length || new Set(keys).size !== keys.length ||
            keys.some(key => typeof key !== "string" || !key || key === "enabled" || key === "paused") ||
            config.orientation && (config.orientation.length !== 3 || !config.orientation.every(Number.isFinite))) {
            throw new TypeError("Invalid static showcase configuration.");
        }
        super(host, options);
        this.project = project;
        this.config = config;
        this.models = new Map(this.config.models.map(model => [model.id, model]));
        this.controllers = new Map();
        this.warmFailures = new Set();
        this.adaptiveDensity = config.adaptiveFullscreenDensity && !this.profile;
        this.mobileDensity = Boolean(this.profile && config.models.some(model => model.mobileWebGL));
    }

    supports(project) { return project === this.project; }
    get startKey() { return this.models.keys().next().value; }
    get orientation() { return this.config.orientation ?? [0.54, -0.56, 0]; }
    get canvasLabel() { return `${this.project.title} point cloud. Drag to rotate.`; }

    async loadModules() {
        const [canvas, source, morph, cycle, handoff] = await Promise.all([
            import("../../local/PointCloudCanvas.js"), import("../../local/StaticPointCloud.js"),
            import("../../local/PointCloudMorph.js"), import("../../local/AnimatedModelCycle.js"),
            import("./CreatureVisualHandoff.js")
        ]);
        morph.validateOrbit3D({ ...morph.orbit3DDefaults, ...this.config.transition });
        return { ...canvas, ...source, ...morph, ...cycle, ...handoff };
    }

    baseCountFor(key) { return this.models.get(key).count ?? this.config.count ?? 3000; }

    canvasBudget(key) {
        const count = this.baseCountFor(key);
        return Math.min(count, this.profile?.count ?? count);
    }

    mobileTarget(key, available) {
        const count = this.view.gpu ? this.models.get(key).mobileWebGL?.count : undefined;
        return Math.min(available, count ?? this.canvasBudget(key));
    }

    settingsFor(key) {
        const count = this.baseCountFor(key);
        return {
            ...this.config.appearance, ...this.models.get(key).appearance,
            count: Math.min(this.canvasBudget(key), this.sources.get(key)?.model.length ?? count),
            zoom: this.config.zoom ?? this.profile?.zoom ?? 1.65,
            quality: this.profile?.quality ?? "native",
            motionMode: "auto", speed: this.config.rotationSpeed ?? 0.45
        };
    }

    createCycle() {
        const cycle = new this.modules.AnimatedModelCycle(
            key => this.change(key), () => this.cancelPending(), this.models.keys()
        );
        cycle.configure(Object.fromEntries([...this.models].map(([key, model]) => [key, model.dwell ?? 8])));
        return cycle;
    }

    context(project, showDetail, artwork) {
        if (!showDetail || !this.supports(project)) this.abortLoads();
        super.context(project, showDetail, artwork);
    }

    visibility() {
        super.visibility();
        if (document.hidden || this.panel?.hidden || this.panel?.inert) this.abortLoads();
    }

    abortLoads() {
        for (const controller of this.controllers.values()) controller.abort();
        this.controllers.clear();
        this.loads.clear();
    }

    async prepared(key) {
        if (this.sources.has(key)) return this.sources.get(key);
        if (this.loads.has(key)) return this.loads.get(key);
        const controller = new AbortController();
        this.controllers.set(key, controller);
        const baseCount = this.baseCountFor(key);
        let density;
        const mobile = this.models.get(key).mobileWebGL;
        if (this.adaptiveDensity) {
            density = { stablePrefixes: [baseCount, ...fullscreenDensityTiers.map(tier => tier.count)] };
        } else if (this.mobileDensity && mobile) {
            density = { mobile: { baseCount, canvasCount: this.canvasBudget(key), ...mobile } };
        } else if (this.config.adaptiveFullscreenDensity) {
            density = { limit: baseCount };
        }
        const pending = this.modules.loadStaticCloud(this.models.get(key).asset, controller.signal, density).then(source => {
            if (controller.signal.aborted || this.disposed) {
                source.dispose();
                throw new DOMException("Showcase load cancelled.", "AbortError");
            }
            // Retain the displayed source and the next model only.
            const active = this.view?.presentation.source;
            for (const [id, cached] of this.sources) {
                if (cached !== active) {
                    cached.dispose();
                    this.sources.delete(id);
                }
            }
            this.sources.set(key, source);
            return source;
        });
        this.loads.set(key, pending);
        try { return await pending; }
        finally {
            if (this.controllers.get(key) === controller) {
                this.controllers.delete(key);
                this.loads.delete(key);
            }
        }
    }

    fitInitialZoom() {}
    updateDensity(dt) {
        const { view } = this;
        const available = view.presentation.source.model.length;
        if (this.mobileDensity) {
            const key = view.cycle.current;
            view.canvasPointLimit = this.canvasBudget(key);
            this.applyDensity(this.mobileTarget(key, available), dt);
            return;
        }
        if (!this.adaptiveDensity) return;
        const base = Math.min(this.baseCountFor(view.cycle.current), available);
        const full = this.panel?.dataset.fullscreen;
        if (view.gpu && full) {
            // The backing store is intentionally held during the camera transition.
            // The transformed box measures the area actually presented on screen.
            const { width, height } = view.canvas.getBoundingClientRect();
            const shortEdge = Math.min(width, height) * view.effectiveDpr(width, height);
            while (this.densityTier < fullscreenDensityTiers.length &&
                shortEdge >= fullscreenDensityTiers[this.densityTier].shortEdge + densityHysteresis) {
                this.densityTier++;
            }
            while (this.densityTier > 0 &&
                shortEdge < fullscreenDensityTiers[this.densityTier - 1].shortEdge - densityHysteresis) {
                this.densityTier--;
            }
        } else this.densityTier = 0;
        const target = fullscreenDensityTiers[this.densityTier - 1]?.count ?? base;
        this.applyDensity(Math.min(available, Math.max(base, target)), dt);
    }

    present(source, options) {
        const capacity = this.adaptiveDensity ? fullscreenDensityTiers.at(-1).count : undefined;
        if (this.mobileDensity && !this.view.presentation) this.view.canvasPointLimit = options.appearance.count;
        this.view.presentSource(source, { ...options, capacity }, this.modules.PointCloudMorph);
    }

    presentNext(key, source) {
        const appearance = this.settingsFor(key);
        const previousCount = this.view.model.activeCount;
        if (this.mobileDensity) {
            this.view.canvasPointLimit = this.canvasBudget(key);
            appearance.count = this.mobileTarget(key, source.model.length);
        } else if (this.adaptiveDensity && this.densityTier > 0) {
            const retained = Math.min(source.model.length, this.densityTarget, this.view.settings.count);
            appearance.count = Math.max(appearance.count, retained);
        }
        this.present(source, { morph: true, appearance, choreography: this.config.transition });
        for (let i = this.adaptiveDensity || this.mobileDensity ? previousCount : 0; i < appearance.count; i++) {
            this.view.model[i].participation = 1;
        }
    }

    warmNext() {
        const { cycle, inspecting, motion } = this.view;
        const next = cycle.next;
        const warmAt = Math.min(1, cycle.hold[cycle.current] / 2);
        if (cycle.enabled && !cycle.paused && !motion.matches && !inspecting && cycle.elapsed >= warmAt &&
            !this.sources.has(next) && !this.loads.size && !this.warmFailures.has(next)) {
            this.prepared(next).catch(error => {
                if (error.name !== "AbortError") this.warmFailures.add(next);
            });
        }
    }

    returnToNetwork(done) {
        this.abortLoads();
        super.returnToNetwork(done);
    }

    initialize() {
        this.bindWindow();
        if (!document.hidden && !this.panel?.hidden && !this.panel?.inert) return super.initialize();
    }

    dispose() {
        this.abortLoads();
        super.dispose();
    }
}
