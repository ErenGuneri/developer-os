import { rotationMatrix } from "../../local/PointCloudProjection.js";

const smooth = t => t*t*t*(10+t*(-15+6*t));
const mix = (a,b,t) => a+(b-a)*t;
const clamp = v => Math.max(0,Math.min(1,v));

// Temporary screen-aligned endpoints live in the SAME 3D presentation pool.
// No second renderer, animation, or 2D particle engine runs during the handoff.
export class CreatureVisualHandoff {
    constructor(view, artwork) {
        this.view=view;this.artwork=artwork;this.progress=0;this.goal=1;
        const s=view.settings, orientation=view.renderOrientation();
        this.rotation=Array.from(rotationMatrix(orientation.x,orientation.y,orientation.z));
        const canvas=view.canvas.getBoundingClientRect(),sx=view.width/canvas.width,sy=view.height/canvas.height,symbol=artwork.getBoundingClientRect();
        const dots=Array.from(artwork.querySelectorAll("circle"),dot=>{
            const box=dot.getBoundingClientRect();
            const color=getComputedStyle(dot).fill.match(/[\d.]+/g).slice(0,3).map(v=>Number(v)/255);
            return {x:(box.x+box.width/2-canvas.x)*sx/view.width,y:(box.y+box.height/2-canvas.y)*sy/view.height,
                svgX:Number(dot.getAttribute("cx"))/24,svgY:Number(dot.getAttribute("cy"))/24,
                radius:box.width/symbol.width/2,opacity:Number(dot.getAttribute("opacity")??1),rgb:color};
        });
        const records=new Map(view.project().map(p=>[p.id,{...p}]));
        this.saved=view.model.slice(0,view.model.activeCount).map(p=>({...p,normal:[...p.normal],rgb:[...p.rgb],glowRGB:[...p.glowRGB]}));
        const order=this.saved.map((p,i)=>i).sort((a,b)=>(records.get(a)?.x??0)-(records.get(b)?.x??0)||a-b);
        const sorted=dots.sort((a,b)=>a.x-b.x||a.y-b.y),count=order.length;
        this.dots=[];this.target=[];
        order.forEach((id,rank)=>{
            const index=Math.floor(rank*sorted.length/count),dot=sorted[index];
            const copies=Math.ceil((index+1)*count/sorted.length)-Math.ceil(index*count/sorted.length);
            this.dots[id]={...dot,opacity:1-Math.pow(1-dot.opacity,1/copies)};
            const p=this.saved[id],r=records.get(id),cue=r?.depthCue??0;
            this.target[id]={radius:p.radius*(s.sizeByDepth?(r?.size??1):1),
                opacity:r?Math.min(1,p.opacity*(p.participation??1)*p.brightness*(s.depthShading?(0.35+0.65*cue)*(0.57+0.43*cue):1)*r.light):0};
        });
        view.motionPaused=true;
        view.renderSettings={...s,lighting:false,depthShading:false,sizeByDepth:false,frontOnly:false};
    }
    update(dt) {
        const delta=dt/0.85;
        this.progress=clamp(this.progress+(this.goal?delta:-delta));
        this.paint();
        return this.progress===this.goal;
    }
    paint() {
        const v=this.view,s=v.settings,m=this.rotation,t=smooth(this.progress);
        const focal=Math.min(v.width,v.height)*0.44/Math.tan(s.fov*Math.PI/360)*s.zoom;
        const symbol=this.artwork.getBoundingClientRect(),canvas=v.canvas.getBoundingClientRect(),sx=v.width/canvas.width,sy=v.height/canvas.height;
        for(let i=0;i<this.saved.length;i++) {
            const p=v.model[i],q=this.saved[i],dot=this.dots[i],target=this.target[i];
            const px=(symbol.x+dot.svgX*symbol.width-canvas.x)*sx,py=(symbol.y+dot.svgY*symbol.height-canvas.y)*sy;
            const rx=(px-v.width/2)*s.distance/focal,ry=-(py-v.height/2)*s.distance/focal;
            p.x=mix(m[0]*rx+m[3]*ry,q.x,t);p.y=mix(m[1]*rx+m[4]*ry,q.y,t);p.z=mix(m[2]*rx+m[5]*ry,q.z,t);
            for(let k=0;k<3;k++){p.rgb[k]=mix(dot.rgb[k],q.rgb[k],t);p.glowRGB[k]=mix(dot.rgb[k],q.glowRGB[k],t);}
            p.opacity=mix(dot.opacity,target.opacity,t);p.participation=1;p.brightness=1;
            p.radius=mix(dot.radius*symbol.width*sx,target.radius,t);p.glow=q.glow*t;p.glowRadius=q.glowRadius;
        }
        v.model.revision++;v.model.appearanceRevision++;v.invalidate();
    }
    restore() {
        for(let i=0;i<this.saved.length;i++)Object.assign(this.view.model[i],this.saved[i]);
        this.view.model.revision++;this.view.model.appearanceRevision++;
        this.view.renderSettings=null;this.view.motionPaused=false;this.view.invalidate();
    }
}
