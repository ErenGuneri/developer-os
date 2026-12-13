// The owning PointCloudCanvas supplies visible delta time from its existing tick.
export class AnimatedModelCycle {
    constructor(request,cancel=()=>{}) { this.request=request;this.cancel=cancel;this.enabled=false;this.paused=false;this.elapsed=0;this.current=null;this.hold={lumiraptor:8,skywhale:8}; }
    configure({enabled=this.enabled,paused=this.paused,lumiraptor=this.hold.lumiraptor,skywhale=this.hold.skywhale}={}) {
        if(typeof enabled!=="boolean"||typeof paused!=="boolean"||![lumiraptor,skywhale].every(n=>Number.isFinite(n)&&n>=1&&n<=120))throw new TypeError("Invalid cycle timing.");
        const changed=enabled!==this.enabled||paused!==this.paused;
        if(enabled!==this.enabled)this.elapsed=0;
        if(this.pending&&(!enabled||paused))this.cancel();
        Object.assign(this,{enabled,paused});Object.assign(this.hold,{lumiraptor,skywhale});
        if(changed)this.onReport?.();
    }
    select(key) { this.current=key;this.elapsed=this.reported=0;if(!Object.hasOwn(this.hold,key))this.enabled=false; }
    get needsFrame() { return this.enabled&&!this.paused&&!this.pending&&!this.disposed; }
    update(dt,{reduced=false,busy=false}={}) {
        if(reduced){this.configure({enabled:false});return;}
        if(!this.needsFrame||busy||this.pending||!this.current)return;
        this.elapsed+=dt;
        if(this.elapsed-(this.reported??0)>=0.25){this.reported=this.elapsed;this.onReport?.();}
        if(this.elapsed+1e-8<this.hold[this.current])return;
        const elapsed=this.elapsed;this.elapsed=0;this.pending=true;
        const next=this.current==="lumiraptor"?"skywhale":"lumiraptor";
        // null is an opt-in neutral cancellation: retain dwell and explicit pause.
        Promise.resolve().then(()=>this.request(next)).then(ok=>{if(!this.disposed){if(ok)this.select(next);else if(ok===null)this.elapsed=elapsed;else this.paused=true;}})
            .catch(()=>{this.paused=true;}).finally(()=>{this.pending=false;});
    }
    dispose(){if(this.pending)this.cancel();this.disposed=true;this.enabled=false;this.request=this.cancel=this.onReport=null;}
}
