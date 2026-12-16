const baseCount = 3000;
const showcaseZoom = 1.70;
const densityTiers = [
    { shortEdge: 0, gpuCount: baseCount, canvasCount: baseCount },
    { shortEdge: 320, gpuCount: 3600, canvasCount: 3300 },
    { shortEdge: 420, gpuCount: 4500, canvasCount: 3600 },
    { shortEdge: 450, gpuCount: 6000, canvasCount: 3600 },
    { shortEdge: 540, gpuCount: 8000, canvasCount: 3900 }
];
const densityHysteresis = 12;
const densityFadeSeconds = 0.35;

// Lightweight production adapter. Importing Projects never loads Three or GLBs.
export class CreatureShowcase {
    constructor(host, { profile, wake, minimumCount = baseCount } = {}) {
        // An external surface can supply a bounded budget and wake a parked tick.
        this.profile=profile;this.wake=wake;this.minimumCount=minimumCount;
        this.host=host;this.sources=new Map();this.loads=new Map();this.requestId=0;
        this.densityTier=0;
        this.observer=new MutationObserver(()=>this.visibility());
        this.onVisibility=()=>this.visibility();
        document.addEventListener("visibilitychange",this.onVisibility);
        this.onPageHide=e=>{if(!e.persisted)this.dispose();};
        window.addEventListener("pagehide",this.onPageHide);
    }
    bindWindow() {
        if(this.panel||this.profile)return;
        this.panel=this.host.closest(".window-preview");
        if(this.panel)this.observer.observe(this.panel,{attributes:true,attributeFilter:["hidden","inert"]});
    }
    get visible() { return Boolean(this.wanted&&!document.hidden&&this.host.isConnected&&!this.panel?.hidden&&!this.panel?.inert); }
    context(project,showDetail,artwork) {
        this.bindWindow();
        if(this.artwork&&this.artwork!==artwork)this.artwork.style.visibility="";
        this.artwork=artwork;
        this.wanted=Boolean(showDetail&&this.supports(project));
        if(!this.wanted){this.requestId++;this.cancelPending();this.cancelHandoff();this.artwork.style.visibility="";}
        else {
            this.error=null;
            if(this.returned){this.returned=null;if(this.handoff)this.handoff.goal=1;}
        }
        this.visibility();
        if(this.wanted&&!this.view&&!this.loading)this.initialize();
    }
    supports(project) { return project.visual.showcase==="creatures"; }
    prepare() { if(!this.view&&!this.loading)this.initialize(); }
    visibility() {
        const active=this.visible;
        if(!active)this.view?.setVisible(false);
        else {this.view?.setVisible(true);this.view?.invalidate();}
    }
    async loadModules() {
        const [canvas,source,morph,cycle,presets,handoff]=await Promise.all([
            import("../../local/PointCloudCanvas.js"),import("../../local/AnimatedSurfaceCloud.js"),
            import("../../local/PointCloudMorph.js"),import("../../local/AnimatedModelCycle.js"),
            import("../../local/animatedModelPresets.js"),import("./CreatureVisualHandoff.js")]);
        return {...canvas,...source,...morph,...cycle,...presets,...handoff};
    }
    get startKey() { return "lumiraptor"; }
    get orientation() { return this.modules.creatureOrientation; }
    get canvasLabel() { return "Animated Space Odyssey creature. Drag to rotate."; }
    settingsFor(key) { return {...this.modules.creaturePresets[key].appearance,count:baseCount,zoom:showcaseZoom,...this.profile}; }
    createCycle() {
        return new this.modules.AnimatedModelCycle(key=>this.change(key),()=>this.cancelPending());
    }
    fitInitialZoom() {
        if(this.profile && this.view.settings.zoom !== this.profile.zoom)this.view.configure({zoom:this.profile.zoom});
    }
    present(source, options) { this.view.presentAnimated(source, options, this.modules.PointCloudMorph); }
    async initialize() {
        this.loading=true;const request=++this.requestId;
        let element;
        try {
            const modules=await this.loadModules();
            if(this.disposed||request!==this.requestId)return;
            this.modules=modules;
            const model=await this.prepared(this.startKey);
            if(this.disposed||request!==this.requestId)return;
            element=document.createElement("canvas");element.className="projects-creature-canvas";
            element.setAttribute("aria-label",this.canvasLabel);element.setAttribute("role","img");
            this.host.append(element);
            const appearance=this.settingsFor(this.startKey);
            this.view=new modules.PointCloudCanvas(element,{external:true,onInvalidate:this.wake,...appearance});
            this.present(model,{appearance});
            for(let i=0;i<this.view.model.length;i++) this.view.model[i].participation=Number(i<appearance.count);
            this.view.presentation.releaseSource=()=>{}; // Bounded owner cache; inactive sources receive no tick.
            const [x,y,z]=this.orientation;
            this.view.setOrientation(x,y,z);
            this.view.configureAutoReturn({x,y,z});
            this.view.cycleInteraction="temporary";
            this.view.cycle=this.createCycle();
            this.view.cycle.select(this.startKey);this.view.cycle.configure({enabled:!this.view.motion.matches});
            this.reduced=this.view.motion.matches;
            this.view.setPresentationHidden(true);this.phase="symbol";this.visibility();
            this.error=null;
        } catch(error){
            this.view?.dispose();element?.remove();this.view=null;
            if(!this.disposed&&request===this.requestId&&error.name!=="AbortError")this.error=error.message;
        }
        finally{this.loading=false;if(!this.disposed)this.wake?.();}
    }
    async prepared(key) {
        if(this.sources.has(key))return this.sources.get(key);
        if(this.loads.has(key))return this.loads.get(key);
        const pending=(async()=>{
            const {acquireAnimatedAsset}=await import("../../local/AnimatedGLBAssets.js");
            const preset=this.modules.creaturePresets[key],asset=await acquireAnimatedAsset(preset.url);
            if(this.disposed){asset.release();throw Error("Disposed showcase");}
            let source;
            try{source=new this.modules.AnimatedSurfaceCloud(asset,{clip:preset.clip,stableBaseCount:this.minimumCount});source.setAppearance(preset.material);}
            catch(error){asset.release();throw error;}
            this.sources.set(key,source);return source;
        })();
        this.loads.set(key,pending);
        try{return await pending;}finally{this.loads.delete(key);}
    }
    async change(key) {
        const request=++this.requestId;
        try {
            const source=await this.prepared(key);
            if(this.disposed||request!==this.requestId)return null;
            return await new Promise(resolve=>{this.pending={key,source,resolve,request};});
        }catch(error){
            if(this.disposed||request!==this.requestId||error.name==="AbortError")return null;
            this.error=error.message;return false;
        }
    }
    cancelPending() {
        if(this.pending){this.pending.resolve(null);this.pending=null;}
        // A pending cache read may finish, but never attach stale content.
        if(!this.loading)this.requestId++;
    }
    startHandoff(forward) {
        const v=this.view;
        if(!this.handoff){
            v.presentation.sync(v.settings);v.resize(this.host.clientWidth,this.host.clientHeight);
            this.handoff=new this.modules.CreatureVisualHandoff(v,this.artwork);
            this.handoff.progress=forward?0:1;
        }
        this.handoff.goal=forward?1:0;this.phase="handoff";
        this.artwork.style.visibility="hidden";v.setPresentationHidden(false);this.handoff.paint();
    }
    returnToNetwork(done) {
        this.cancelPending();
        if(this.view&&this.phase!=="symbol"&&!this.view.motion.matches) {this.returned=done;this.startHandoff(false);}
        else this.completeReturn(done);
    }
    completeReturn(done) {this.hide();this.wanted=false;this.requestId++;this.visibility();done?.();}
    hide() {this.phase="symbol";this.view?.setPresentationHidden(true);if(this.artwork)this.artwork.style.visibility="";}
    cancelHandoff() {if(this.handoff){this.handoff.restore();this.handoff=null;}this.returned=null;this.hide();}
    updateDensity(dt) {
        const view = this.view;
        if (view.layoutPaused) return;
        if (this.profile) {
            if (this.profile.zoom !== view.settings.zoom) view.configure({zoom:this.profile.zoom});
            this.applyDensity(this.profile.count, dt);
            return;
        }
        const shortEdge = Math.min(view.width, view.height);
        while (this.densityTier < densityTiers.length - 1 &&
            shortEdge >= densityTiers[this.densityTier + 1].shortEdge + densityHysteresis) {
            this.densityTier++;
        }
        while (this.densityTier > 0 && shortEdge < densityTiers[this.densityTier].shortEdge - densityHysteresis) {
            this.densityTier--;
        }
        const pixels = view.width * view.height * view.dpr ** 2;
        const tier = densityTiers[this.densityTier];
        const gpuCount = pixels > 2_000_000 ? Math.min(tier.gpuCount, 6400) : tier.gpuCount;
        this.applyDensity(view.gpu ? gpuCount : tier.canvasCount, dt);
    }
    applyDensity(target, dt) {
        const view = this.view;
        const morphing = Boolean(view.presentation.transition);
        let count = view.settings.count;
        if (target === this.densityTarget && !this.densityFading && (count === target || morphing)) return;
        this.densityTarget = target;

        // Extending the working prefix during Orbit would redo its assignment.
        // Existing slots can still fade, and a larger request applies on settlement.
        if (!morphing && target > count) {
            count = target;
            view.configure({count});
        }
        const delta = view.motion.matches ? 1 : Math.min(dt / densityFadeSeconds, 1);
        let changed = false, hasFadingTail = false, fading = false;
        for (let i = this.minimumCount; i < count; i++) {
            const point = view.model[i];
            const previous = point.participation;
            const wanted = i < target;
            point.participation = wanted ? Math.min(1, previous + delta) : Math.max(0, previous - delta);
            changed ||= point.participation !== previous;
            hasFadingTail ||= !wanted && point.participation > 0;
            fading ||= point.participation !== Number(wanted);
        }
        this.densityFading = fading;
        if (changed) {
            view.model.appearanceRevision++;
            view.invalidate();
        }
        if (!morphing && target < count && !hasFadingTail) view.configure({count:target});
    }
    presentNext(key, source) {
        source.configure({playing:true});
        const appearance={...this.modules.creaturePresets[key].appearance,count:this.view.settings.count};
        this.present(source,{morph:true,appearance,time:0});
    }
    warmNext() {
        const v=this.view;
        // Prepare the second source once, after entry.
        if(!v.motion.matches&&!v.inspecting&&v.cycle.elapsed>1&&!this.sources.has("skywhale")&&!this.loads.size&&!this.warmFailed)
            this.prepared("skywhale").catch(()=>{this.warmFailed=true;});
    }
    update(dt) {
        if(this.visible&&!this.view&&!this.loading&&!this.error)this.initialize();
        const v=this.view;if(!v||!this.visible)return;
        if(this.reduced!==v.motion.matches){this.reduced=v.motion.matches;v.cycle.configure({enabled:!this.reduced});}
        v.setVisible(true);v.setLayoutPaused(["entering","restoring"].includes(this.panel?.dataset.fullscreen));
        if(this.phase!=="model")v.update(0);
        if(!v.canDraw||!v.width){if(!v.intersecting&&(v.gpu||v.loadingGPU))v.releaseGPU();return;}
        if(this.phase==="symbol") {
            this.fitInitialZoom();
            if(v.motion.matches){this.phase="model";this.artwork.style.visibility="hidden";v.setPresentationHidden(false);}
            else this.startHandoff(true);
        }
        if(this.handoff) {
            if(this.handoff.update(v.motion.matches?1:Math.min(dt,0.05))){
                const forward=this.handoff.goal===1;this.handoff.restore();this.handoff=null;
                if(forward)this.phase="model";
                else {const done=this.returned;this.returned=null;this.completeReturn(done);}
            }
        }else if(this.phase==="model") {
            this.updateDensity(Math.min(dt,0.05));
            if(this.pending&&!v.inspecting){
                const {key,source,resolve}=this.pending;this.pending=null;
                try {this.presentNext(key,source);resolve(true);}
                catch(error){this.error=error.message;resolve(false);}
            }
            v.update(Math.min(dt,0.05));
            this.warmNext();
        }
        v.render();
    }
    dispose() {
        if(this.disposed)return;this.disposed=true;this.requestId++;this.cancelPending();this.cancelHandoff();
        this.observer.disconnect();document.removeEventListener("visibilitychange",this.onVisibility);window.removeEventListener("pagehide",this.onPageHide);
        this.view?.dispose();this.view?.canvas.remove();for(const source of this.sources.values())source.dispose();this.sources.clear();
    }
}
