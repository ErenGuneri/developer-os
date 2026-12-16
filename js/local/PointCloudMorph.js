import { pointLimit, rotationMatrix } from "./PointCloudProjection.js";

export const orbit3DDefaults = Object.freeze({ mode: "orbit", duration: 1.8, rotation: 360, strength: 0.95,
    axis: "viewer", direction: 1, stagger: 0.5, flare: 1.65 });
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => { x = clamp(x); return x * x * x * (10 + x * (-15 + x * 6)); };
const mix = (a, b, t) => a + (b - a) * t;
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >>> 16) / 255, (n >>> 8 & 255) / 255, (n & 255) / 255]; };
export function validateOrbit3D(settings) {
    if (!["orbit", "direct"].includes(settings.mode) || !["viewer", "x", "y", "z"].includes(settings.axis) || ![1, -1].includes(settings.direction)) throw new TypeError("Invalid 3D morph mode or axis.");
    for (const [k, a, b] of [["duration",0,5], ["rotation",0,360], ["strength",0,1], ["stagger",0,0.5], ["flare",0,2]]) {
        if (!Number.isFinite(settings[k]) || settings[k] < a || settings[k] > b) throw new RangeError(`Invalid 3D morph ${k}.`);
    }
    return settings;
}
const spread = n => { n &= 1023; n = (n | n << 16) & 0x030000ff; n = (n | n << 8) & 0x0300f00f; n = (n | n << 4) & 0x030c30c3; return (n | n << 2) & 0x09249249; };
const quantize=(v,lo,hi)=>Math.round(clamp((v-lo)/(hi-lo||1))*1023);
function expandBounds(p,min,max) {
    min[0]=Math.min(min[0],p.x);min[1]=Math.min(min[1],p.y);min[2]=Math.min(min[2],p.z);
    max[0]=Math.max(max[0],p.x);max[1]=Math.max(max[1],p.y);max[2]=Math.max(max[2],p.z);
}
export function spatialOrder(points, count, index = i => i, bounds) {
    const min = bounds?.min ?? [Infinity, Infinity, Infinity], max = bounds?.max ?? [-Infinity, -Infinity, -Infinity];
    if (!bounds) for (let i = 0; i < count; i++) expandBounds(points[index(i)],min,max);
    const keys = new Uint32Array(count), ids = Array.from({ length: count }, (_, i) => i);
    for (let i = 0; i < count; i++) {
        const p = points[index(i)];
        keys[i] = spread(quantize(p.x,min[0],max[0])) | spread(quantize(p.y,min[1],max[1])) << 1 | spread(quantize(p.z,min[2],max[2])) << 2;
    }
    return ids.sort((a,b) => keys[a] - keys[b] || a-b);
}

// Persistent presentation identities are independent of either asset's immutable
// surface bindings. Only the destination mixer lives during a frozen-pose morph.
export class PointCloudMorph {
    constructor(source, settings, capacity = pointLimit) {
        if (!Number.isInteger(capacity) || capacity < 1 || capacity > pointLimit) throw new RangeError("Invalid presentation capacity.");
        this.releaseSource = source => source.dispose();
        this.capacity = capacity; this.map = new Int32Array(capacity); this.start = new Float64Array(capacity * 17);
        this.model = Array.from({ length: capacity }, (_, id) => ({ id, x:0, y:0, z:0, normal:[0,0,1], rgb:[0,0,0], glowRGB:[0,0,0],
            opacity:0, brightness:1, glow:0, radius:1, glowRadius:0, accent:false, materialName:"" }));
        Object.assign(this.model, { dynamic:true, presentation:true, resolvedAppearance:true, revision:0, appearanceRevision:0, activeCount:0 });
        this.target = {}; this.axisMatrix = new Float64Array(9); this.progress = 1; this.matchingMs = this.updateMs = 0;
        this.adopt(source, settings);
    }
    colors(settings) { return { base:rgb(settings.baseColor), accent:rgb(settings.accentColor) }; }
    resolve(p, settings, colors, out) {
        const color = p.color ? rgb(p.color) : p.accent ? colors.accent : colors.base;
        out.rgb ??= [0,0,0]; out.glowRGB ??= [0,0,0];
        for (let k=0;k<3;k++) out.rgb[k] = out.glowRGB[k] = color[k];
        out.opacity = settings.opacity * p.opacity; out.brightness = settings.brightness * (p.brightness ?? 1);
        out.glow = settings.glowIntensity * (p.accent ? 1 : 0.35) * (p.glow ?? 1);
        out.radius = settings.radius; out.glowRadius = settings.glowRadius;
        return out;
    }
    adopt(source, settings) {
        if (this.source && this.source !== source) this.releaseSource(this.source);
        this.source = source; this.transition = null; this.model.morphing = false; this.progress = 1;
        this.count = Math.min(settings.count, source.model.length, this.capacity);
        source.seek(source.time, this.count);
        if (source.sampleOrder) this.map.set(source.sampleOrder.slice(0,this.capacity));
        else for (let i=0;i<this.count;i++) this.map[i] = Math.floor(i * source.model.length / this.count);
        this.lastRevision = this.lastAppearance = -1; this.lastSettings = null;
        this.sync(settings, this.count);
    }
    sync(settings, count = settings.count) {
        if (this.transition || this.disposed) return false;
        count = Math.min(count, this.source.model.length, this.capacity);
        if (count !== this.count) {
            this.count = count;
            if (this.source.sampleOrder) {
                if (this.source.activeCount !== count) this.source.updateGeometry(count, this.map);
            } else {
                if (this.source.activeCount !== count) this.source.seek(this.source.time, count);
                for (let i=0;i<count;i++) this.map[i] = Math.floor(i * this.source.model.length / count);
            }
            this.lastRevision = this.lastAppearance = -1;
        }
        const geometry = this.lastRevision !== this.source.model.revision;
        const appearance = this.lastAppearance !== this.source.model.appearanceRevision || this.lastSettings !== settings;
        if (!geometry && !appearance) return false;
        const colors = appearance ? this.colors(settings) : null;
        for (let i=0;i<count;i++) {
            const p = this.model[i], q = this.source.model[this.map[i]];
            if (geometry) { p.x=q.x; p.y=q.y; p.z=q.z; for(let k=0;k<3;k++) p.normal[k]=q.normal[k]; }
            if (appearance) { this.resolve(q,settings,colors,p); p.accent=q.accent; p.materialName=this.source.samples[this.map[i]].materialName; p.transient=false; }
        }
        if (geometry) this.model.revision++;
        if (appearance) this.model.appearanceRevision++;
        for(let i=count;i<this.model.activeCount;i++) {this.model[i].opacity=0;this.model[i].transient=false;}
        this.model.activeCount = count;
        this.lastRevision=this.source.model.revision; this.lastAppearance=this.source.model.appearanceRevision; this.lastSettings=settings;
        return true;
    }
    begin(source, settings, choreography = orbit3DDefaults, orientation = {x:0,y:0,z:0}, immediate = false, startTime = source.time) {
        const s = validateOrbit3D({ ...orbit3DDefaults, ...choreography });
        const previousCount = this.model.activeCount;
        const count = Math.min(settings.count, source.model.length, this.capacity), total = Math.max(previousCount,count);
        source.seek(startTime,count);
        const started=performance.now();
        // Newly activated identities inherit a visible start, with zero alpha.
        for(let i=previousCount;i<total;i++) {
            const p=this.model[i], q=this.model[i % previousCount];
            p.x=q.x; p.y=q.y; p.z=q.z;
            for(let k=0;k<3;k++){p.normal[k]=q.normal[k];p.rgb[k]=q.rgb[k];p.glowRGB[k]=q.glowRGB[k];}
            p.opacity=0; p.brightness=q.brightness; p.glow=q.glow; p.radius=q.radius; p.glowRadius=q.glowRadius;
        }
        for(let i=0;i<total;i++) {
            const p=this.model[i], j=i*17;
            p.transient=true;
            this.start[j]=p.x;this.start[j+1]=p.y;this.start[j+2]=p.z;
            for(let k=0;k<3;k++){this.start[j+3+k]=p.normal[k];this.start[j+6+k]=p.rgb[k];this.start[j+9+k]=p.glowRGB[k];}
            this.start[j+12]=p.opacity;this.start[j+13]=p.brightness;this.start[j+14]=p.glow;this.start[j+15]=p.radius;this.start[j+16]=p.glowRadius;
        }
        const destinationIndex = i => source.sampleOrder?.[i] ?? Math.floor(i * source.model.length / count);
        const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
        for(let i=0;i<total;i++) {expandBounds(this.model[i],min,max);expandBounds(source.model[destinationIndex(i%count)],min,max);}
        const bounds = { min, max };
        // Match stable source prefixes independently so a later density drop
        // keeps the same surface samples, even after a fullscreen morph.
        const prefixes = source.stablePrefixes?.filter(size => size < count) ?? [];
        let first = 0, destination;
        for (const end of [...prefixes, count]) {
            const origin = spatialOrder(this.model, end - first, i => first + i, bounds);
            destination = spatialOrder(source.model, end - first, i => destinationIndex(first + i), bounds);
            for (let rank = 0; rank < origin.length; rank++) this.map[first + origin[rank]] = destinationIndex(first + destination[rank]);
            first = end;
        }
        if (total > count && prefixes.length) destination = spatialOrder(source.model, count, destinationIndex, bounds);
        for(let i=count;i<total;i++) this.map[i]=destinationIndex(destination[Math.floor((i-count)*count/(total-count))]);
        const axis=s.axis === "viewer" ? Array.from(rotationMatrix(orientation.x,orientation.y,orientation.z,this.axisMatrix).slice(6,9))
            : [Number(s.axis==="x"),Number(s.axis==="y"),Number(s.axis==="z")];
        const center=min.map((v,k)=>(v+max[k])/2);
        if(this.source !== source) this.releaseSource(this.source);
        this.source=source; this.count=count; this.model.activeCount=total; this.model.morphing=true;
        this.transition={ settings:{...s}, appearance:settings, colors:this.colors(settings), elapsed:0,
            duration:s.duration+(s.mode==="orbit"?s.stagger:0), count,total,axis,center };
        this.matchingMs=performance.now()-started; this.progress=0; this.resume=0;
        if(immediate || !this.transition.duration) this.finish();
    }
    finish() {
        const tr=this.transition; if(!tr) return;
        const order=this.source.sampleOrder;
        if (order) {
            // The matched prefix is a permutation of the base destination.
            // Restore the distinct extra bindings once the outgoing points are gone.
            for (let i=tr.count;i<Math.min(this.capacity,order.length);i++) this.map[i]=order[i];
        }
        this.transition=null; this.model.morphing=false; this.progress=1;
        this.lastRevision=this.lastAppearance=-1; this.lastSettings=null;
        this.sync(tr.appearance,tr.count);
    }
    update(dt, settings, reduced = false) {
        if(this.disposed) return false;
        const started=performance.now(); let changed=false,deformation=0;
        if(this.transition) {
            const tr=this.transition, s=tr.settings;
            if(settings.count!==tr.count && Math.min(settings.count,this.source.model.length,this.capacity)!==tr.count) {
                const axis=tr.axis;this.begin(this.source,settings,s,{x:0,y:0,z:0},reduced);if(this.transition)this.transition.axis=axis;
            }
            const current=this.transition;
            if(!current) return true;
            if(current.appearance!==settings) {current.appearance=settings;current.colors=this.colors(settings);}
            current.elapsed=Math.min(current.duration,current.elapsed+dt); this.progress=current.duration?current.elapsed/current.duration:1;
            if(reduced || this.progress===1) this.finish();
            else {
                const [ax,ay,az]=current.axis, [cx,cy,cz]=current.center;
                for(let i=0;i<current.total;i++) {
                    const p=this.model[i], q=this.source.model[this.map[i]], j=i*17;
                    const delay=s.mode==="orbit"&&current.total>1?s.stagger*i/(current.total-1):0;
                    const u=clamp((current.elapsed-delay)/(s.duration||1e-9)), blend=smooth(u);
                    let x=mix(this.start[j],q.x,blend), y=mix(this.start[j+1],q.y,blend), z=mix(this.start[j+2],q.z,blend);
                    if(s.mode==="orbit") {
                        const theta=-s.direction*s.rotation*Math.PI/180*blend, c=Math.cos(theta), sn=Math.sin(theta), w=s.strength*Math.sin(Math.PI*u)**2;
                        const vx=x-cx, vy=y-cy, vz=z-cz, dot=ax*vx+ay*vy+az*vz;
                        x+=w*(vx*c+(ay*vz-az*vy)*sn+ax*dot*(1-c)-vx);
                        y+=w*(vy*c+(az*vx-ax*vz)*sn+ay*dot*(1-c)-vy);
                        z+=w*(vz*c+(ax*vy-ay*vx)*sn+az*dot*(1-c)-vz);
                    }
                    p.x=x;p.y=y;p.z=z;
                    for(let k=0;k<3;k++) p.normal[k]=mix(this.start[j+3+k],q.normal[k],blend);
                    const length=Math.hypot(...p.normal)||1; for(let k=0;k<3;k++) p.normal[k]/=length;
                    const target=this.resolve(q,current.appearance,current.colors,this.target);
                    for(let k=0;k<3;k++) { p.rgb[k]=mix(this.start[j+6+k],target.rgb[k],blend); p.glowRGB[k]=mix(this.start[j+9+k],target.glowRGB[k],blend); }
                    const flare=s.mode==="orbit"?s.flare*Math.sin(Math.PI*u)**2:0;
                    p.opacity=mix(this.start[j+12],i<current.count?target.opacity:0,blend);
                    p.brightness=mix(this.start[j+13],target.brightness,blend)*(1+flare*0.25);
                    p.glow=mix(this.start[j+14],target.glow,blend)*(1+flare);
                    p.radius=mix(this.start[j+15],target.radius,blend);p.glowRadius=mix(this.start[j+16],target.glowRadius,blend);
                }
                this.model.revision++;this.model.appearanceRevision++;
            }
            changed=true;
        } else {
            this.resume=Math.min(0.18,(this.resume??0.18)+dt);
            const revision=this.source.model.revision;
            this.source.update(dt*smooth(this.resume/0.18),Math.min(settings.count,this.source.model.length,this.capacity),
                this.source.sampleOrder ? this.map : undefined);
            if(revision!==this.source.model.revision)deformation=this.source.deformationMs??0;
            changed=this.sync(settings);
        }
        this.frameMs=performance.now()-started;this.updateMs=Math.max(0,this.frameMs-deformation);return changed;
    }
    get moving() { return Boolean(this.transition || this.source.moving); }
    dispose() { if(this.disposed) return;this.disposed=true;this.releaseSource(this.source);this.transition=null;this.model.length=0;this.map=this.start=null; }
}
