import { asNormalizedCloud, createProjectionBuffer, defaultPointCapacity, pointCameraDefaults, pointLimit, projectCloud, projectedShape, sortPointDepth } from "./PointCloudProjection.js";
import { parseOBJ, parsePointJSON, readPointFile, sampleSurface } from "./PointCloudSources.js";
import { PointCloudRenderer } from "./PointCloudRenderer.js";
import { containedCanvasPoint } from "./LocalCanvasDrawing.js";
import { localParticleScheduler } from "./LocalParticleScheduler.js";
import { PointCloudFrameStats } from "./PointCloudFrameStats.js";
import { CreatureOrientationRecovery } from "./CreatureOrientationRecovery.js";

export const defaultOrientation = Object.freeze({ x: 0.54, y: -0.56, z: 0 });
export const pointCloudSettings = Object.freeze({
    ...pointCameraDefaults, count: 3000, radius: 0.9, baseColor: "#eeeeee", accentColor: "#2585ff",
    brightness: 1, opacity: 0.83, glowIntensity: 0.16, glowRadius: 4, sizeByDepth: true,
    depthShading: true, depthSort: true, lighting: true, frontOnly: false, motionMode: "manual", speed: 0.45,
    rendererMode: "auto", quality: "native"
});
export const pointCloudQuality = Object.freeze({ native: Infinity, balanced: 1.5, economy: 1 });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const tau = Math.PI * 2;
const ranges = { distance: [0.2, 12], fov: [15, 95], zoom: [0.2, 4], near: [0.01, 1], count: [1, pointLimit],
    radius: [0.2, 4], brightness: [0, 2], opacity: [0, 1], glowIntensity: [0, 1], glowRadius: [0, 16], speed: [0, 3] };
function validated(settings) {
    for (const [key, [min, max]] of Object.entries(ranges)) {
        if (!Number.isFinite(settings[key]) || settings[key] < min || settings[key] > max) throw new RangeError(`Invalid ${key}.`);
    }
    if (!Number.isInteger(settings.count) || !["perspective", "orthographic"].includes(settings.projection) ||
        !["manual", "auto", "follow"].includes(settings.motionMode) ||
        !["auto", "three", "canvas"].includes(settings.rendererMode) || !Object.hasOwn(pointCloudQuality, settings.quality) ||
        ![settings.baseColor, settings.accentColor].every(c => typeof c === "string" && /^#[\da-f]{6}$/i.test(c)) ||
        !["sizeByDepth", "depthShading", "depthSort", "lighting", "frontOnly"].every(k => typeof settings[k] === "boolean")) {
        throw new TypeError("Invalid point cloud settings.");
    }
    return settings;
}

export class PointCloudCanvas {
    constructor(canvas, { external = false, onRender, onInvalidate, loadGPU = () => import("./ThreePointCloudRenderer.js"), ...settings } = {}) {
        this.canvas = canvas;
        this.external = external;
        this.onRender = onRender;
        this.onInvalidate = onInvalidate;
        this.loadGPU = loadGPU;
        this.frames = new PointCloudFrameStats();
        this.backendRevision = 0;
        this.settings = validated({ ...pointCloudSettings, ...settings });
        this.renderer = new PointCloudRenderer(canvas);
        this.buffer = createProjectionBuffer();
        this.model = [];
        this.orientation = { ...defaultOrientation };
        this.follow = { x: 0, y: 0 };
        this.pointer = { x: 0, y: 0 };
        this.velocity = { x: 0, y: 0 };
        this.width = this.height = 0;
        this.visible = this.intersecting = this.dirty = true;
        this.events = new AbortController();
        this.motion = matchMedia("(prefers-reduced-motion: reduce)");
        this.motion.addEventListener("change", () => { if(this.motion.matches)this.cycle?.configure({enabled:false});this.stopMovement(); this.invalidate(); }, { signal: this.events.signal });
        const listen = (name, callback, options) => canvas.addEventListener(name, callback, { ...options, signal: this.events.signal });
        listen("pointerdown", event => this.beginDrag(event));
        listen("pointermove", event => this.movePointer(event));
        listen("pointerleave", () => { this.hovering = false; this.invalidate(); });
        listen("pointerup", event => this.endDrag(event));
        listen("pointercancel", event => this.endDrag(event, true));
        listen("lostpointercapture", event => this.endDrag(event, true));
        listen("wheel", event => {
            if (!event.ctrlKey || !this.canDraw) return;
            this.inspectCycle();
            this.inspectOrientation();
            event.preventDefault();
            this.configure({ zoom: clamp(this.settings.zoom * Math.exp(-event.deltaY * 0.002), 0.2, 4) });
        }, { passive: false });
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) this.stopMovement();
            this.invalidate();
        }, { signal: this.events.signal });
        window.addEventListener("blur", () => { this.stopMovement(); this.invalidate(); }, { signal: this.events.signal });
        this.resizeObserver = new ResizeObserver(([entry]) => {
            this.pendingSize = entry.contentRect;
            this.invalidate();
        });
        this.intersectionObserver = new IntersectionObserver(([entry]) => {
            this.intersecting = entry.isIntersecting;
            if (!this.intersecting) this.stopMovement();
            this.invalidate();
        });
        this.resizeObserver.observe(canvas);
        this.intersectionObserver.observe(canvas);
        this.resize(canvas.clientWidth, canvas.clientHeight);
        if (!external) localParticleScheduler.add(this);
    }

    get canDraw() { return !this.disposed && this.visible && this.intersecting && !document.hidden; }
    get needsFrame() {
        if (!this.canDraw) return false;
        if (this.dirty || this.pendingSize && !this.layoutPaused) return true;
        if ((this.presentation?.moving || this.cycle?.needsFrame) && !this.motion.matches && !this.motionPaused) return true;
        if (!this.model.length || !this.width || !this.height || this.motion.matches || this.motionPaused || this.drag) return false;
        const { motionMode, speed } = this.settings;
        return Boolean(this.velocity.x || this.velocity.y || motionMode === "auto" && (speed || this.orientationRecovery?.pending) ||
            motionMode === "follow" && (this.follow.x !== this.followTargetX || this.follow.y !== this.followTargetY));
    }
    get followTargetX() { return this.hovering ? (this.pointer.y / this.height - 0.5) * 0.28 * this.settings.speed : 0; }
    get followTargetY() { return this.hovering ? (this.pointer.x / this.width - 0.5) * 0.38 * this.settings.speed : 0; }
    invalidate() {
        if (this.disposed) return;
        this.dirty = true;
        if (!this.external) localParticleScheduler.wake();
        else this.onInvalidate?.();
    }
    configure(patch) {
        const next = validated({ ...this.settings, ...patch });
        if (next.motionMode !== this.settings.motionMode) { this.stopMovement(); this.orientationRecovery?.cancel(); }
        const modeChanged = next.rendererMode !== this.settings.rendererMode;
        const qualityChanged = next.quality !== this.settings.quality;
        this.settings = next;
        if (modeChanged) {
            this.releaseGPU();
            this.backendError = null;
            this.frames.reset();
        }
        if (qualityChanged) this.frames.reset();
        this.invalidate();
    }
    setModel(model) {
        if (this.disposed) return;
        const next = asNormalizedCloud(model);
        this.loadController?.abort();
        this.loadController = null;
        this.releaseAnimated(); this.cycle?.configure({enabled:false}); this.meshInspection = false;
        this.model = next;
        this.frames.reset();
        this.buffer.records.length = this.buffer.visible.length = 0;
        this.invalidate();
    }
    async loadGLB(source, options = {}) {
        if (this.disposed) return false;
        const controller = new AbortController();
        this.loadController?.abort(); this.loadController = controller;
        let asset, animated;
        try {
            const [{ acquireAnimatedAsset }, { AnimatedSurfaceCloud }, { PointCloudMorph }] = await Promise.all([
                import("./AnimatedGLBAssets.js"), import("./AnimatedSurfaceCloud.js"),import("./PointCloudMorph.js")]);
            if (controller.signal.aborted) return false;
            asset = await acquireAnimatedAsset(source);
            if (controller.signal.aborted) { asset.release(); return false; }
            animated = new AnimatedSurfaceCloud(asset, options);
            if (controller.signal.aborted || this.disposed) { animated.dispose(); return false; }
            if(options.material) animated.setAppearance(options.material);
            if(options.playback) animated.configure(options.playback);
            if(options.time !== undefined) animated.seek(options.time,Math.min(options.appearance?.count??this.settings.count,animated.model.length));
            this.presentAnimated(animated,options,PointCloudMorph);
            return true;
        } catch (error) {
            if (animated) animated.dispose(); else asset?.release();
            if (controller.signal.aborted) return false;
            throw error;
        } finally { if (this.loadController === controller) this.loadController = null; }
    }
    // A production owner may retain two prepared, inactive sources between cycles.
    presentAnimated(animated, options, PointCloudMorph) {
        this.presentSource(animated, options, PointCloudMorph);
        this.animated = animated;
    }
    presentSource(source, options, PointCloudMorph) {
        const appearance = { ...options.appearance };
        if (options.morph && this.presentation) {
            for (const key of ["distance", "fov", "zoom", "projection", "near", "motionMode", "speed"]) delete appearance[key];
        }
        const next = validated({ ...this.settings, ...appearance });
        if (!this.presentation) {
            const capacity = options.capacity ?? Math.max(defaultPointCapacity, source.model.length);
            this.presentation = new PointCloudMorph(source, next, capacity);
        } else if (options.morph) this.presentation.begin(source, next, options.choreography, this.renderOrientation(), this.motion.matches, options.time);
        else this.presentation.adopt(source, next);
        this.animated = null;
        this.meshInspection = false;
        this.model = this.presentation.model;
        this.settings = next;
        this.frames.reset();
        this.buffer.records.length = this.buffer.visible.length = 0;
        this.invalidate();
    }
    releaseAnimated() {
        if(this.presentation)this.presentation.dispose();else this.animated?.dispose();
        this.presentation=this.animated=null; this.orientationRecovery=null;
    }
    configureAutoReturn(target, settings) {
        if (!target) this.orientationRecovery = null;
        else if (this.orientationRecovery) this.orientationRecovery.configure(settings);
        else this.orientationRecovery = new CreatureOrientationRecovery(target, settings);
        this.invalidate();
    }
    inspectOrientation() {
        if (this.settings.motionMode === "auto" && this.orientationRecovery?.settings.enabled) this.orientationRecovery.interact();
        this.invalidate();
    }
    inspectCycle() { if(this.cycleInteraction !== "temporary") this.cycle?.configure({paused:true}); }
    get inspecting() {
        const recovery=this.orientationRecovery;
        return Boolean(this.drag || recovery?.pending && recovery.state.elapsed < recovery.settings.idleDelay);
    }
    configureAnimation(patch) { if (this.animated) { this.animated.configure(patch); this.invalidate(); } }
    setAnimationClip(name) { if (this.animated) { this.animated.selectClip(name); this.invalidate(); } }
    seekAnimation(time) { if (this.animated) { this.animated.seek(time, this.settings.count); this.invalidate(); } }
    configureMaterialAccent(patch) { if (this.animated) { this.animated.setAppearance(patch); this.invalidate(); } }
    setMeshInspection(enabled) { this.meshInspection = Boolean(enabled && this.animated); this.invalidate(); }
    async load(file, { seed = 14 } = {}) {
        if (/\.glb$/i.test(file?.name)) return this.loadGLB(file, { seed });
        if (this.disposed) return false;
        this.loadController?.abort();
        const controller = this.loadController = new AbortController();
        try {
            const text = await readPointFile(file, controller.signal);
            if (controller.signal.aborted) return false;
            const model = /\.obj$/i.test(file.name) ? sampleSurface(parseOBJ(text), pointLimit, seed) : parsePointJSON(text);
            this.setModel(model);
            return true;
        } catch (error) {
            if (controller.signal.aborted) return false;
            throw error;
        } finally {
            if (this.loadController === controller) this.loadController = null;
        }
    }
    setOrientation(x, y, z) {
        if (![x, y, z].every(Number.isFinite)) throw new TypeError("Invalid orientation.");
        this.stopMovement();
        this.orientationRecovery?.cancel();
        this.orientation.x = x % tau; this.orientation.y = y % tau; this.orientation.z = z % tau;
        this.invalidate();
    }
    resetView() {
        this.inspectCycle();
        if(this.orientationRecovery) {
            this.configure({projection:"perspective",distance:3.5,zoom:1.45,fov:42});
            const {x,y,z}=this.orientationRecovery.target;this.setOrientation(x,y,z);return;
        }
        this.configure({ distance: pointCameraDefaults.distance, zoom: 1, fov: pointCameraDefaults.fov });
        this.setOrientation(defaultOrientation.x, defaultOrientation.y, defaultOrientation.z);
    }
    setVisible(visible, keepFrame = false) {
        if (this.disposed) return;
        if (this.visible === visible) {
            if (!visible && !keepFrame && (this.gpu || this.loadingGPU)) this.releaseGPU();
            return;
        }
        this.visible = visible;
        if (!visible) {
            this.stopMovement();
            if (!keepFrame || !this.gpu) this.releaseGPU();
            this.frames.reset();
        }
        this.invalidate();
    }
    setLayoutPaused(paused) {
        if (this.layoutPaused === paused || this.disposed) return;
        this.layoutPaused = paused;
        if (!paused) this.pendingSize = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
        this.invalidate();
    }
    resize(width, height) {
        if (this.disposed || !Number.isFinite(width + height) || width <= 0 || height <= 0 || width > 8192 || height > 8192) return;
        const dpr = this.effectiveDpr(width, height);
        if (width === this.width && height === this.height && dpr === this.dpr) return;
        this.width = width; this.height = height; this.dpr = dpr;
        this.canvas.width = Math.max(1, Math.round(width * dpr));
        this.canvas.height = Math.max(1, Math.round(height * dpr));
        this.invalidate();
    }
    effectiveDpr(width = this.width, height = this.height) {
        return Math.min(window.devicePixelRatio || 1, pointCloudQuality[this.settings.quality], 4096 / Math.max(width, height));
    }

    get activeRenderer() { return this.gpu ? "three" : "canvas"; }
    releaseGPU() {
        this.backendRevision++;
        this.loadingGPU = false;
        if (this.gpu) {
            this.gpu.dispose();
            this.gpu.canvas.remove();
            this.gpu = null;
        }
        this.canvas.style.opacity = "";
    }
    handleGPUFailure(error) {
        this.releaseGPU();
        this.backendError = error?.message || "WebGL 2 unavailable.";
        this.frames.reset();
        this.invalidate();
    }
    ensureGPU() {
        if (this.settings.rendererMode === "canvas" || this.loadingGPU || this.gpu || this.backendError || !this.model.length) return;
        const revision = this.backendRevision;
        this.loadingGPU = true;
        this.loadGPU().then(({ ThreePointCloudRenderer }) => {
            if (this.disposed || revision !== this.backendRevision) return;
            this.loadingGPU = false;
            if (!this.canDraw) return;
            const canvas = document.createElement("canvas");
            canvas.className = "point-cloud-canvas cloud-gpu-layer";
            canvas.setAttribute("aria-hidden", "true");
            const gpu = new ThreePointCloudRenderer(canvas, () => this.handleGPUFailure(new Error("WebGL context lost.")),
                { requireAcceleration: this.settings.rendererMode === "auto" });
            this.canvas.before(canvas);
            this.gpu = gpu;
            canvas.style.visibility = this.presentationHidden ? "hidden" : "";
            this.frames.reset();
            this.invalidate();
        }).catch(error => {
            if (!this.disposed && revision === this.backendRevision) this.handleGPUFailure(error);
        });
    }
    setPresentationHidden(hidden) {
        this.presentationHidden = hidden;
        const value = hidden ? "hidden" : "";
        this.canvas.style.visibility = value;
        if (this.gpu) this.gpu.canvas.style.visibility = value;
    }
    screenToLocal(x, y, out = {}) { return containedCanvasPoint(this.canvas, this.width, this.height, x, y, out); }
    beginDrag(event, { capture = this.canvas, yawOnly = false, origin = event } = {}) {
        if (!this.canDraw || this.motionPaused || origin.button !== 0 || this.drag) return;
        this.screenToLocal(origin.clientX, origin.clientY, this.pointer);
        if (this.pointer.x < 0 || this.pointer.y < 0 || this.pointer.x > this.width || this.pointer.y > this.height) return;
        try { capture.setPointerCapture(event.pointerId); } catch { return; }
        this.inspectCycle();
        this.drag = { id: event.pointerId, x: this.pointer.x, y: this.pointer.y, time: origin.timeStamp, capture, yawOnly };
        if(this.settings.motionMode === "auto" && this.orientationRecovery?.settings.enabled) this.orientationRecovery.interact(true);
        this.velocity.x = this.velocity.y = 0;
        this.hovering = false;
        this.invalidate();
    }
    movePointer(event) {
        if (!this.canDraw || this.motionPaused || this.drag && event.pointerId !== this.drag.id) return;
        this.screenToLocal(event.clientX, event.clientY, this.pointer);
        if (!this.drag) {
            if (event.pointerType === "mouse" && this.settings.motionMode === "follow" && !this.motion.matches) {
                this.hovering = this.pointer.x >= 0 && this.pointer.y >= 0 && this.pointer.x <= this.width && this.pointer.y <= this.height;
                this.invalidate();
            }
            return;
        }
        const drag = this.drag, gain = 3.1 / Math.min(this.width, this.height);
        const dx = drag.yawOnly ? 0 : (this.pointer.y - drag.y) * gain;
        const dy = (this.pointer.x - drag.x) * gain;
        this.orientation.x = (this.orientation.x + dx) % tau;
        this.orientation.y = (this.orientation.y + dy) % tau;
        const dt = Math.max(0.008, (event.timeStamp - drag.time) / 1000);
        this.velocity.x = clamp(dx / dt, -7, 7); this.velocity.y = clamp(dy / dt, -7, 7);
        drag.x = this.pointer.x; drag.y = this.pointer.y; drag.time = event.timeStamp;
        this.invalidate();
    }
    endDrag(event, cancel = false) {
        if (!this.drag || event && event.pointerId !== this.drag.id) return;
        const { id, time, capture } = this.drag;
        this.drag = null;
        if(this.orientationRecovery?.dragging) { this.orientationRecovery.release(); this.velocity.x = this.velocity.y = 0; }
        if (capture.hasPointerCapture(id)) capture.releasePointerCapture(id);
        if (cancel || this.motion.matches || event?.timeStamp - time > 110) this.velocity.x = this.velocity.y = 0;
        this.invalidate();
    }
    stopMovement() {
        this.endDrag(null, true);
        this.velocity.x = this.velocity.y = this.follow.x = this.follow.y = 0;
        this.hovering = false;
    }
    update(dt) {
        if (!this.canDraw || !Number.isFinite(dt) || dt < 0) return;
        if (!this.layoutPaused) {
            if (this.pendingSize) {
                const { width, height } = this.pendingSize;
                this.pendingSize = null;
                this.resize(width, height);
            } else if (this.width && this.dpr !== this.effectiveDpr()) {
                this.resize(this.width, this.height);
            }
        }
        if (this.presentation && !this.motionPaused) {
            const wasMorphing=Boolean(this.presentation.transition);
            const changed = this.presentation.update(this.motion.matches ? 0 : Math.min(dt, 0.05), this.settings, this.motion.matches);
            if (changed) this.dirty = true;
            this.cycle?.update(this.motion.matches?0:Math.min(dt,0.05),{reduced:this.motion.matches,busy:Boolean(wasMorphing || this.presentation.transition || this.loadController || this.meshInspection || this.cycleInteraction === "temporary" && this.inspecting)});
        }
        if (!this.needsFrame || this.motion.matches || this.motionPaused || this.drag || !dt) return;
        dt = Math.min(dt, 0.05);
        const { motionMode, speed } = this.settings;
        if (motionMode === "auto" && this.orientationRecovery?.update(dt, this.orientation, speed)) {
            this.velocity.x = this.velocity.y = 0;
            this.dirty = true;
            return;
        }
        const velocity = this.velocity, decay = Math.exp(-8 * dt), turn = (1 - decay) / 8;
        const oldX = this.orientation.x, oldY = this.orientation.y, oldFollowX = this.follow.x, oldFollowY = this.follow.y;
        this.orientation.x = (this.orientation.x + velocity.x * turn) % tau;
        this.orientation.y = (this.orientation.y + velocity.y * turn + (motionMode === "auto" ? speed * dt : 0)) % tau;
        velocity.x = Math.abs(velocity.x * decay) < 0.005 ? 0 : velocity.x * decay;
        velocity.y = Math.abs(velocity.y * decay) < 0.005 ? 0 : velocity.y * decay;
        if (motionMode === "follow") {
            const x = this.followTargetX, y = this.followTargetY;
            this.follow.x = Math.abs(x - this.follow.x) < 0.0005 ? x : x + (this.follow.x - x) * decay;
            this.follow.y = Math.abs(y - this.follow.y) < 0.0005 ? y : y + (this.follow.y - y) * decay;
        }
        if (oldX !== this.orientation.x || oldY !== this.orientation.y || oldFollowX !== this.follow.x || oldFollowY !== this.follow.y) this.dirty = true;
    }
    renderOrientation() {
        this.projectedRotation ??= {};
        this.projectedRotation.x = this.orientation.x + this.follow.x;
        this.projectedRotation.y = this.orientation.y + this.follow.y;
        this.projectedRotation.z = this.orientation.z;
        return this.projectedRotation;
    }
    project(presentationLimit) {
        const settings=this.renderSettings??this.settings;
        return projectCloud(this.model, this.renderOrientation(), settings, this.width, this.height,
            settings.opacity > 0 && settings.brightness > 0 ? settings.count : 0, this.buffer, settings, presentationLimit);
    }
    snapshot() { return projectedShape(this.project(), this.width, this.height); }
    render() {
        if (!this.canDraw || !this.width || !this.dirty) return false;
        this.ensureGPU();
        this.presentation?.sync(this.settings);
        const renderStart = performance.now();
        const settings=this.renderSettings??this.settings;
        let drawn;
        if (this.gpu) {
            try {
                drawn = this.meshInspection && this.animated && !this.presentation?.transition
                    ? this.gpu.drawMesh(this.animated, this.renderOrientation(), this.settings, this.width, this.height, this.dpr)
                    : this.gpu.draw(this.model, this.renderOrientation(), settings, this.width, this.height, this.dpr);
                this.canvas.style.opacity = "0";
            } catch (error) {
                this.handleGPUFailure(error);
            }
        }
        if (drawn === undefined) {
            const visible = this.project(this.canvasPointLimit);
            if (settings.depthSort) sortPointDepth(visible);
            drawn = this.renderer.draw(visible, settings, this.width, this.height, this.dpr);
        }
        this.dirty = false;
        this.renderMs = performance.now() - renderStart;
        if (this.needsFrame || this.drag) this.frames.record(performance.now());
        else this.frames.reset();
        this.onRender?.(drawn, this);
        return true;
    }
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.stopMovement();
        this.loadController?.abort();
        this.loadController = null;
        this.events.abort();
        this.resizeObserver.disconnect(); this.intersectionObserver.disconnect();
        if (!this.external) localParticleScheduler.remove(this);
        this.releaseGPU();
        this.releaseAnimated();this.cycle?.dispose();this.cycle=null;
        this.renderer.dispose();
        this.model = [];
        this.buffer.records.length = this.buffer.visible.length = 0;
        this.pendingSize = this.onRender = this.onInvalidate = null;
        this.canvas.width = this.canvas.height = 0;
    }
}
