// Lightweight production adapter. Importing Projects never loads Three or GLBs.
export class CreatureShowcase {
    constructor(host) {
        this.host=host;this.sources=new Map();this.loads=new Map();this.requestId=0;
        this.observer=new MutationObserver(()=>this.visibility());
        this.onVisibility=()=>this.visibility();
        document.addEventListener("visibilitychange",this.onVisibility);
        this.onPageHide=e=>{if(!e.persisted)this.dispose();};
        window.addEventListener("pagehide",this.onPageHide);
    }
    bindWindow() {
        if(this.panel)return;
        this.panel=this.host.closest(".window-preview");
        if(this.panel)this.observer.observe(this.panel,{attributes:true,attributeFilter:["hidden","inert"]});
    }
    get visible() { return Boolean(this.wanted&&!document.hidden&&this.host.isConnected&&!this.panel?.hidden&&!this.panel?.inert); }
    context(project,showDetail,artwork) {
        this.bindWindow();
        if(this.artwork&&this.artwork!==artwork)this.artwork.style.visibility="";
        this.artwork=artwork;
        this.wanted=Boolean(showDetail&&project.visual.showcase==="creatures");
        if(!this.wanted){this.requestId++;this.cancelPending();this.cancelHandoff();this.artwork.style.visibility="";}
        else {
            this.error=null;
            if(this.returned){this.returned=null;if(this.handoff)this.handoff.goal=1;}
        }
        this.visibility();
        if(this.wanted&&!this.view&&!this.loading)this.initialize();
    }
    prepare() { if(!this.view&&!this.loading)this.initialize(); }
    visibility() {
        const active=this.visible;
        if(!active)this.view?.setVisible(false);
        else {this.view?.setVisible(true);this.view?.invalidate();}
    }
    async initialize() {
        this.loading=true;const request=++this.requestId;
        try {
            const [canvas,source,morph,cycle,presets,handoff]=await Promise.all([
                import("../../local/PointCloudCanvas.js"),import("../../local/AnimatedSurfaceCloud.js"),
                import("../../local/PointCloudMorph.js"),import("../../local/AnimatedModelCycle.js"),
                import("../../local/animatedModelPresets.js"),import("./CreatureVisualHandoff.js")]);
            if(this.disposed||request!==this.requestId)return;
            Object.assign(this,{modules:{...canvas,...source,...morph,...cycle,...presets,...handoff}});
            const model=await this.prepared("lumiraptor");
            if(this.disposed||request!==this.requestId)return;
            const element=document.createElement("canvas");element.className="projects-creature-canvas";
            element.setAttribute("aria-label","Animated Space Odyssey creature. Drag to rotate.");element.setAttribute("role","img");
            this.host.append(element);
            this.view=new canvas.PointCloudCanvas(element,{external:true,...presets.creaturePresets.lumiraptor.appearance});
            this.view.presentAnimated(model,{appearance:presets.creaturePresets.lumiraptor.appearance},morph.PointCloudMorph);
            this.view.presentation.releaseSource=()=>{}; // Bounded owner cache; inactive sources receive no tick.
            this.view.setOrientation(...presets.creatureOrientation);
            this.view.configureAutoReturn({x:presets.creatureOrientation[0],y:presets.creatureOrientation[1],z:0});
            this.view.cycleInteraction="temporary";
            this.view.cycle=new cycle.AnimatedModelCycle(key=>this.change(key),()=>this.cancelPending());
            this.view.cycle.select("lumiraptor");this.view.cycle.configure({enabled:!this.view.motion.matches});
            this.reduced=this.view.motion.matches;
            this.view.setPresentationHidden(true);this.phase="symbol";this.visibility();
            this.error=null;
        } catch(error){this.error=error.message;}
        finally{this.loading=false;}
    }
    async prepared(key) {
        if(this.sources.has(key))return this.sources.get(key);
        if(this.loads.has(key))return this.loads.get(key);
        const pending=(async()=>{
            const {acquireAnimatedAsset}=await import("../../local/AnimatedGLBAssets.js");
            const preset=this.modules.creaturePresets[key],asset=await acquireAnimatedAsset(preset.url);
            if(this.disposed){asset.release();throw Error("Disposed showcase");}
            let source;
            try{source=new this.modules.AnimatedSurfaceCloud(asset,{clip:preset.clip});source.setAppearance(preset.material);}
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
        }catch(error){this.error=error.message;return false;}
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
    update(dt) {
        if(this.visible&&!this.view&&!this.loading&&!this.error)this.initialize();
        const v=this.view;if(!v||!this.visible)return;
        if(this.reduced!==v.motion.matches){this.reduced=v.motion.matches;v.cycle.configure({enabled:!this.reduced});}
        v.setVisible(true);v.setLayoutPaused(["entering","restoring"].includes(this.panel?.dataset.fullscreen));
        if(this.phase!=="model")v.update(0);
        if(!v.canDraw||!v.width){if(!v.intersecting&&(v.gpu||v.loadingGPU))v.releaseGPU();return;}
        if(this.phase==="symbol") {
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
            if(this.pending&&!v.inspecting){
                const {key,source,resolve}=this.pending;this.pending=null;
                source.seek(0,3000);source.configure({playing:true});
                v.presentAnimated(source,{morph:true,appearance:this.modules.creaturePresets[key].appearance},this.modules.PointCloudMorph);
                resolve(true);
            }
            v.update(Math.min(dt,0.05));
            // Prepare the second source once, after entry; no second renderer/mixer tick.
            if(!v.motion.matches&&!v.inspecting&&v.cycle.elapsed>1&&!this.sources.has("skywhale")&&!this.loads.size&&!this.warmFailed)
                this.prepared("skywhale").catch(()=>{this.warmFailed=true;});
        }
        v.render();
    }
    dispose() {
        if(this.disposed)return;this.disposed=true;this.requestId++;this.cancelPending();this.cancelHandoff();
        this.observer.disconnect();document.removeEventListener("visibilitychange",this.onVisibility);window.removeEventListener("pagehide",this.onPageHide);
        this.view?.dispose();this.view?.canvas.remove();for(const source of this.sources.values())source.dispose();this.sources.clear();
    }
}
