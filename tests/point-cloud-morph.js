import { PointCloudMorph, orbit3DDefaults, validateOrbit3D, spatialOrder } from "../js/local/PointCloudMorph.js";
import { AnimatedModelCycle } from "../js/local/AnimatedModelCycle.js";
import { PointCloudCanvas, pointCloudSettings } from "../js/local/PointCloudCanvas.js";
import { creaturePresets } from "../js/local/animatedModelPresets.js";
import { PointCloudRenderer } from "../js/local/PointCloudRenderer.js";
import { projectCloud, createProjectionBuffer } from "../js/local/PointCloudProjection.js";
import { ThreePointCloudRenderer } from "../js/local/ThreePointCloudRenderer.js";
import { clearAnimatedAssetCache } from "../js/local/AnimatedGLBAssets.js";
import { CreatureOrientationRecovery, shortestAngle } from "../js/local/CreatureOrientationRecovery.js";

const checks=[],check=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
const near=(a,b,e=1e-7)=>Math.abs(a-b)<e;
const frame=()=>new Promise(r=>requestAnimationFrame(r));
const wait=async(fn)=>{for(let i=0;i<300;i++){if(fn())return;await frame();}throw Error("3D morph fixture timed out");};
const style=key=>({...pointCloudSettings,...creaturePresets[key].appearance});
function recoveryChecks() {
    const target={x:Math.PI/180,z:0},r=new CreatureOrientationRecovery(target),p={x:Math.PI*2-0.1,y:4,z:Math.PI*2-0.2};
    check(near(shortestAngle(p.x,target.x),0.1+target.x)&&near(shortestAngle(-Math.PI+0.01,Math.PI-0.01),-0.02),"recovery uses shortest paths across positive and negative angular wrapping");
    r.interact(true);r.update(5,p,0.3);check(p.y===4&&p.x===Math.PI*2-0.1,"drag suspends auto-rotation and recovery");
    r.release();r.update(1.9,p,0.3);check(p.y===4,"inspection delay holds the current yaw phase");
    r.update(0.2,p,0.3);check(p.y>4&&p.y<4.001&&p.x>Math.PI*2-0.1,"recovery eases tilt and gradually accelerates yaw after delay");
    const x=p.x,y=p.y;r.interact();r.update(1,p,0.3);check(p.x===x,"new interaction immediately cancels recovery and restarts the full delay");
    r.update(2.5,p,0.3);check(near(p.x,target.x)&&p.z===0&&near(p.y,y+0.225)&&!r.pending,"completed recovery restores tilt/roll while retaining integrated yaw phase");
    r.interact();r.configure({enabled:false});check(!r.pending&&!r.update(10,p,0.3),"Auto Return can be disabled without affecting the regular rotation path");
    let invalid=false;try{r.configure({duration:0});}catch{invalid=true;}check(invalid,"invalid recovery timing is rejected");
    for(const preset of Object.values(creaturePresets)) {
        const s=preset.appearance;
        check(s.count===3000&&s.radius===0.9&&s.distance===3.5&&s.fov===42&&s.zoom===1.45&&s.projection==="perspective"&&s.motionMode==="auto"&&s.speed===0.3,"bundled creature uses the approved shared camera and motion defaults");
        check(s.depthShading&&s.sizeByDepth&&s.depthSort&&s.lighting&&!s.frontOnly&&near(preset.orientation[0],Math.PI/180)&&near(preset.orientation[1],84*Math.PI/180)&&preset.orientation[2]===0,"bundled particle cues and radian starting pose match approval");
    }
    check(creaturePresets.lumiraptor.appearance.glowIntensity===0.45&&creaturePresets.lumiraptor.appearance.glowRadius===5&&creaturePresets.skywhale.appearance.glowIntensity===0.57&&creaturePresets.skywhale.appearance.glowRadius===6.5,"approved creature glow presets are persisted independently");
    check(pointCloudSettings.motionMode==="manual"&&pointCloudSettings.speed===0.45&&pointCloudSettings.glowIntensity===0.16&&pointCloudSettings.zoom===1,"static/procedural defaults remain unchanged");
}
function source(count,offset=0) {
    const model=Array.from({length:count},(_,id)=>({id,x:0,y:0,z:0,normal:[0,0,1],opacity:1,brightness:1,glow:id%5?1:1.65,accent:id%5===0,animated:true}));
    Object.assign(model,{dynamic:true,revision:0,appearanceRevision:0});
    return {model,samples:model.map(p=>({materialName:p.accent?"LumiOrgans":"DefaultMaterial"})),time:0,moving:true,disposed:false,
        seek(time){this.time=time;for(const p of model){const a=p.id*2.399963;p.x=Math.cos(a)*(0.2+p.id/count*0.5)+offset;p.y=(p.id/count-0.5)*1.4;p.z=Math.sin(a)*0.45+Math.sin(time)*0.03;}model.revision++;},
        update(dt){this.seek(this.time+dt);},dispose(){this.disposed=true;model.length=0;}};
}
const snapshot=model=>model.slice(0,model.activeCount).map(p=>[p.x,p.y,p.z,...p.rgb,...p.glowRGB,p.opacity,p.brightness,p.glow,p.radius,p.glowRadius]);
function logicChecks() {
    check(creaturePresets.lumiraptor.appearance.baseColor==="#2585ff"&&creaturePresets.lumiraptor.appearance.accentColor==="#ff9500"&&creaturePresets.skywhale.appearance.baseColor==="#b026ff","actual creature presets use electric blue/orange and neon purple");
    check(creaturePresets.lumiraptor.material.accentGlow>1&&creaturePresets.lumiraptor.clip==="LumiWalk","Lumiraptor keeps LumiWalk and stronger organ glow");
    check(orbit3DDefaults.duration===1.8&&orbit3DDefaults.rotation===360&&orbit3DDefaults.strength===0.95&&orbit3DDefaults.stagger===0.5&&orbit3DDefaults.flare===1.65&&orbit3DDefaults.direction===1,"3D Orbit starts from the approved artistic references");
    let invalid=false;try{validateOrbit3D({...orbit3DDefaults,axis:"invalid"});}catch{invalid=true;}check(invalid,"invalid choreography is rejected");
    for(const [fromCount,toCount] of [[1000,1000],[1000,3000],[3000,1000],[8000,8000]]) {
        const a=source(fromCount),b=source(toCount,0.15);a.seek(0.5);b.seek(0.75);
        const from={...style("lumiraptor"),count:fromCount},to={...style("skywhale"),count:toCount,radius:1.4,opacity:0.55,brightness:0.8,glowRadius:8};
        const morph=new PointCloudMorph(a,from),pool=morph.model,ids=pool.slice(),before=snapshot(pool);
        const fromSettings=JSON.stringify(from),toSettings=JSON.stringify(to);
        check(pool.every((p,i)=>p.id===i),`${fromCount}/${toCount} allocates stable presentation IDs`);
        morph.begin(b,to,orbit3DDefaults,{x:0.4,y:-0.6,z:0});
        const initial=snapshot(pool);
        check(before.every((row,i)=>row.every((v,k)=>v===initial[i][k])),`${fromCount}/${toCount} begins at the exact displayed pose and appearance`);
        check(a.disposed&&!b.disposed,`${fromCount}/${toCount} releases outgoing deformation and retains destination source`);
        const map=morph.map.slice(0,toCount);check(new Set(map).size===toCount,`${fromCount}/${toCount} destination spatial assignment is a deterministic bijection`);
        const targetTime=b.time;morph.update(0.65,to);const middle=snapshot(pool);
        check(b.time===targetTime,`${fromCount}/${toCount} prepares a held destination pose for a continuous animation handoff`);
        check(middle.some((p,i)=>i<before.length&&Math.abs(p[2]-before[i][2])>0.01),`${fromCount}/${toCount} morph has genuine XYZ displacement`);
        check(pool.slice(0,Math.min(fromCount,toCount)).some(p=>p.rgb[0]>0.15&&p.rgb[2]>0.6&&p.glowRGB[2]>0.5),`${fromCount}/${toCount} body and halo RGB interpolate continuously`);
        check(pool.slice(0,Math.min(fromCount,toCount)).some(p=>p.radius>from.radius&&p.radius<to.radius&&p.opacity<from.opacity&&p.opacity>to.opacity),`${fromCount}/${toCount} radius and opacity blend instead of switching at an endpoint`);
        check(morph.map.slice(0,toCount).every((v,i)=>v===map[i]),`${fromCount}/${toCount} matching is not repeated per frame`);
        morph.update(5,to);
        check(morph.model===pool&&pool.every((p,i)=>p===ids[i]),`${fromCount}/${toCount} completion retains the entire presentation pool`);
        check(pool.activeCount===toCount&&pool.slice(0,toCount).every((p,i)=>{const q=b.model[morph.map[i]];return p.x===q.x&&p.y===q.y&&p.z===q.z&&near(p.rgb[0],176/255)&&near(p.rgb[1],38/255)&&near(p.rgb[2],1)&&near(p.radius,to.radius)&&near(p.opacity,to.opacity);}),`${fromCount}/${toCount} lands on exact destination surface samples and permanent appearance`);
        check(pool.slice(toCount).every(p=>p.opacity===0),`${fromCount}/${toCount} unused identities remain dormant`);
        check(JSON.stringify(from)===fromSettings&&JSON.stringify(to)===toSettings,`${fromCount}/${toCount} flare never mutates permanent settings`);
        const settled=pool[0].z;morph.update(0.02,to);check(b.time>targetTime&&Math.abs(pool[0].z-settled)<0.001,`${fromCount}/${toCount} animation resumes from the exact endpoint with a gentle velocity ramp`);
        morph.dispose();check(b.disposed&&pool.length===0,`${fromCount}/${toCount} cleanup releases source and presentation storage`);
    }
    const a=source(1000),b=source(1000);a.seek(0);b.seek(0);
    const from={...style("lumiraptor"),count:1000},to={...style("skywhale"),count:1000};
    const orbit=new PointCloudMorph(a,from),direct=new PointCloudMorph(source(1000),from);
    direct.source.seek(0);direct.sync(from);
    orbit.begin(b,to,{...orbit3DDefaults,axis:"y",stagger:0});const d=source(1000);d.seek(0);direct.begin(d,to,{...orbit3DDefaults,mode:"direct",stagger:0});
    orbit.update(0.7,to);direct.update(0.7,to);
    check(orbit.model.some((p,i)=>Math.abs(p.z-direct.model[i].z)>0.03),"Orbit curves out of the Direct path in depth rather than projecting a 2D effect");
    const current=snapshot(orbit.model),reverse=source(1000);reverse.seek(0.2);orbit.begin(reverse,from,orbit3DDefaults);
    const reversed=snapshot(orbit.model);
    check(current.every((row,i)=>row.every((v,k)=>v===reversed[i][k])),"interrupted reversal snapshots current XYZ and flared appearance without a reset");
    orbit.update(0.3,from);const latest=source(500);latest.seek(0.8);orbit.begin(latest,{...to,count:500},orbit3DDefaults,undefined,true);
    check(!orbit.transition&&orbit.model.activeCount===500&&latest.time===0.8,"latest explicit request wins and reduced motion resolves directly");
    orbit.dispose();direct.dispose();
    const points=[{x:0.2,y:0,z:0},{x:0,y:0,z:0},{x:0.2,y:0,z:0}];
    check(spatialOrder(points,3).join()===spatialOrder(points,3).join(),"Morton ordering has stable ties");
}
async function cycleChecks() {
    const requests=[];const cycle=new AnimatedModelCycle(async key=>{requests.push(key);return true;});cycle.select("lumiraptor");cycle.configure({enabled:true});
    cycle.update(7.9);check(!requests.length,"cycle holds the creature for its configured eight seconds");cycle.update(0.1);await Promise.resolve();await Promise.resolve();await Promise.resolve();
    check(requests[0]==="skywhale","cycle requests the alternate model after the full dwell");
    await Promise.resolve();cycle.configure({paused:true});const elapsed=cycle.elapsed;cycle.update(30);
    check(cycle.elapsed===elapsed&&requests.length===1,"manual pause prevents unexpected model changes");
    cycle.configure({paused:false});cycle.update(20,{busy:true});check(requests.length===1,"loading, morphing and mesh inspection do not consume dwell time");
    cycle.update(0,{reduced:true});check(!cycle.enabled&&!cycle.needsFrame,"reduced motion disables automatic cycling");
    let cancelled=0;const pending=new AnimatedModelCycle(()=>new Promise(()=>{}),()=>cancelled++);pending.select("lumiraptor");pending.configure({enabled:true});pending.update(8);await Promise.resolve();pending.configure({paused:true});
    check(cancelled===1,"manual inspection cancels a pending automatic load");pending.dispose();cycle.dispose();
}
async function rasterChecks() {
    const canvas=document.createElement("canvas");canvas.width=canvas.height=180;
    const cpu=new PointCloudRenderer(canvas),probe=document.createElement("canvas"),gl=probe.getContext("webgl2");
    let gpu;if(gl){gl.getExtension("WEBGL_lose_context")?.loseContext();gpu=new ThreePointCloudRenderer(document.createElement("canvas"),undefined,{readback:true});}
    const settings={...pointCloudSettings,count:1,projection:"orthographic",depthShading:false,lighting:false,depthSort:false,radius:3,accentColor:"#00ff00"},rotation={x:0,y:0,z:0};
    try {
        for(const hex of ["#2585ff","#ff9500","#b026ff"]) {
            const n=parseInt(hex.slice(1),16),rgb=[n>>>16,(n>>>8)&255,n&255].map(x=>x/255);
            const p={id:0,x:0,y:0,z:0,normal:[0,0,1],rgb:[...rgb],glowRGB:[...rgb],opacity:0.7,brightness:1,glow:0.8,radius:3,glowRadius:12,accent:false};
            const model=Object.assign([p],{dynamic:true,resolvedAppearance:true,revision:1,appearanceRevision:1});
            const visible=projectCloud(model,rotation,settings,180,180,1,createProjectionBuffer());cpu.draw(visible,settings,180,180,1);
            const body=canvas.getContext("2d").getImageData(90,90,1,1).data,halo=canvas.getContext("2d").getImageData(98,90,1,1).data;
            check(rgb.every((v,k)=>Math.abs(body[k]-v*255)<4)&&body[3]>140&&body[3]<210,`${hex} Canvas body color and opacity match the resolved appearance`);
            check(halo[3]>0&&rgb.every((v,k)=>Math.abs(halo[k]-v*255)<22),`${hex} Canvas halo matches its material rather than the global green accent`);
            if(gpu){gpu.draw(model,rotation,settings,180,180,1);const out=new Uint8Array(4),context=gpu.renderer.getContext();context.readPixels(98,89,1,1,context.RGBA,context.UNSIGNED_BYTE,out);
                check(out[3]>0&&rgb.every((v,k)=>Math.abs(out[k]/out[3]-v)<0.16),`${hex} GPU halo preserves its own RGB color`);}
            p.opacity=0;model.appearanceRevision++;cpu.draw(visible,settings,180,180,1);check(canvas.getContext("2d").getImageData(90,90,1,1).data[3]===0,`${hex} zero opacity hides both body and halo`);
        }
        const distinct={id:0,x:0,y:0,z:0,normal:[0,0,1],rgb:[37/255,133/255,1],glowRGB:[1,149/255,0],opacity:1,brightness:1,glow:0.8,radius:3,glowRadius:12,accent:false};
        const separate=Object.assign([distinct],{dynamic:true,resolvedAppearance:true,revision:1,appearanceRevision:1});
        cpu.draw(projectCloud(separate,rotation,settings,180,180,1,createProjectionBuffer()),settings,180,180,1);
        const separateBody=canvas.getContext("2d").getImageData(90,90,1,1).data,separateHalo=canvas.getContext("2d").getImageData(98,90,1,1).data;
        check(separateBody[2]>separateBody[0]&&separateHalo[0]>separateHalo[2],"Canvas independently resolves a blue body and orange halo on the same particle");
        if(gpu){gpu.draw(separate,rotation,settings,180,180,1);const context=gpu.renderer.getContext(),a=new Uint8Array(4),b=new Uint8Array(4);context.readPixels(90,89,1,1,context.RGBA,context.UNSIGNED_BYTE,a);context.readPixels(98,89,1,1,context.RGBA,context.UNSIGNED_BYTE,b);
            check(a[2]>a[0]&&b[0]>b[2],"GPU body and glow RGB buffers are independent");}
        for(let i=0;i<100;i++)cpu.sprite(`#${(i*12917).toString(16).padStart(6,"0")}`);
        check(cpu.glowSprites.size<=64&&cpu.colors.size<=512,"Canvas caches are bounded and reuse glow sprites");
    }finally{cpu.dispose();gpu?.dispose();}
}
async function realChecks() {
    const stage=document.createElement("div");stage.style="position:fixed;left:0;top:40px;width:480px;height:320px";const canvas=document.createElement("canvas");canvas.className="point-cloud-canvas";stage.append(canvas);document.body.append(stage);
    const view=new PointCloudCanvas(canvas,{external:true,rendererMode:"three",count:1000});view.motion={matches:false};
    try{
        await view.loadGLB(creaturePresets.lumiraptor.url,{clip:"LumiWalk",appearance:{...creaturePresets.lumiraptor.appearance,count:1000},material:creaturePresets.lumiraptor.material});view.intersecting=true;view.resize(480,320);view.seekAnimation(0.65);view.update(0);view.render();
        await wait(()=>{view.render();return view.gpu||view.backendError;});view.render();
        view.configureAutoReturn({x:Math.PI/180,y:84*Math.PI/180,z:0});
        view.setOrientation(6.1,1.7,6.2);view.inspectOrientation();
        const recovery=view.orientationRecovery,timeBefore=view.animated.time;
        for(let i=0;i<20;i++)view.update(0.05);
        check(view.orientation.y===1.7&&view.animated.time>timeBefore,"skeletal playback continues throughout the two-second inspection period");
        const elapsed=recovery.state.elapsed;
        view.setVisible(false);view.update(0.05);check(recovery.state.elapsed===elapsed,"hidden lifecycle pauses orientation recovery clock");view.setVisible(true);view.intersecting=true;
        view.motionPaused=true;view.update(0.05);check(recovery.state.elapsed===elapsed,"workspace motion suspension pauses recovery");view.motionPaused=false;
        view.motion={matches:true};view.update(0.05);check(recovery.state.elapsed===elapsed&&view.orientation.y===1.7,"reduced motion prevents recovery and auto-rotation");view.motion={matches:false};
        view.configure({motionMode:"manual"});const manual=JSON.stringify(view.orientation);view.update(0.05);check(!recovery.pending&&JSON.stringify(view.orientation)===manual,"explicit Manual mode cancels recovery and never forces automatic yaw");
        view.configure({motionMode:"auto"});view.inspectOrientation();for(let i=0;i<50;i++)view.update(0.05);
        check(recovery.pending&&view.orientation.x!==6.1&&view.orientation.y>1.7,"recovery resumes with smoothly accelerating yaw");
        await wait(()=>{view.render();return view.gpu||view.backendError;});view.render();
        const pool=view.model,identities=pool.slice(),geometry=view.gpu?.points.geometry,points=view.gpu?.points,attrs=geometry&&{...geometry.attributes};
        const pose=JSON.stringify(view.orientation),camera=[view.settings.zoom,view.settings.distance,view.settings.fov],start=snapshot(pool);
        await view.loadGLB(creaturePresets.skywhale.url,{morph:true,appearance:{...creaturePresets.skywhale.appearance,count:1000},material:creaturePresets.skywhale.material});
        check(view.orientationRecovery===recovery&&recovery.pending,"morph retains the existing orientation recovery without a redundant reset");
        const initial=snapshot(pool);
        check(pool===view.model&&start.every((row,i)=>row.every((v,k)=>v===initial[i][k])),"real Lumiraptor/Skywhale handoff preserves the displayed presentation pool and initial values");
        // API appearance may explicitly include zoom; user controls filter camera fields for morphs.
        check(JSON.stringify(view.orientation)===pose&&view.settings.distance===camera[1]&&view.settings.fov===camera[2],"morph does not reset viewer orientation or projection");
        view.update(0.05);view.render();
        if(view.gpu)check(view.gpu.points===points&&view.gpu.points.geometry===geometry&&Object.entries(attrs).every(([k,a])=>geometry.attributes[k]===a),"first real morph keeps Points, BufferGeometry and every allocated attribute");
        const sourceTime=view.animated.time;for(let i=0;i<60;i++){view.update(0.05);view.render();}
        check(!view.presentation.transition&&view.animated.time>=sourceTime&&view.model.every((p,i)=>p===identities[i]),"real animated destination resumes without replacing identities");
        check(view.model.slice(0,1000).every(p=>near(p.rgb[0],176/255)&&near(p.glowRGB[2],1)),"actual Skywhale particles and halos receive the purple preset");
        await view.loadGLB(creaturePresets.lumiraptor.url,{morph:true,appearance:{...creaturePresets.lumiraptor.appearance,count:3000},material:creaturePresets.lumiraptor.material});view.update(0.05);view.render();
        const validTransition=view.presentation.transition;let rejected=false;try{await view.loadGLB(new File(["invalid"],"bad.glb"),{morph:true});}catch{rejected=true;}
        check(rejected&&view.presentation.transition===validTransition&&view.model===pool,"a failed load preserves the valid in-flight transition");
        if(view.gpu)check(view.gpu.points.geometry===geometry&&view.gpu.points.geometry.index.version>0,"different-count reverse morph reuses buffers and invalidates depth ordering");
        if(view.gpu){view.gpu.renderer.forceContextLoss();await wait(()=>view.backendError&&!view.gpu);check(view.model===pool&&Boolean(view.presentation.transition),"context loss during an active morph retains its timeline and presentation pool");}
        view.setVisible(false);const progress=view.presentation.progress;view.update(0.05);check(view.presentation.progress===progress,"hidden windows pause 3D choreography");view.setVisible(true);view.intersecting=true;
        view.motion={matches:true};view.update(0);view.render();
        check(!view.presentation.transition&&view.model.activeCount===3000,"live reduced motion resolves to the exact requested destination");
        const organs=view.model.slice(0,3000).filter(p=>p.materialName==="LumiOrgans"),body=view.model.slice(0,3000).filter(p=>p.materialName==="DefaultMaterial");
        check(organs.length>0&&body.length>0&&organs.every(p=>near(p.rgb[0],1)&&near(p.glowRGB[1],149/255))&&body.every(p=>near(p.rgb[2],1)&&near(p.glowRGB[0],37/255)),"actual Lumiraptor material membership resolves orange organs and blue body halos");
        check(organs[0].glow>body[0].glow,"actual organs glow more strongly than body particles");
        const current=view.model;const stale=view.loadGLB(creaturePresets.skywhale.url,{morph:true});const latest=view.loadGLB(creaturePresets.lumiraptor.url,{morph:true});
        check(!await stale&&await latest&&view.model===current&&view.animated.clipName==="LumiWalk","rapid loading reversal honors the latest valid request");
        view.configure({rendererMode:"canvas"});view.update(0);view.render();check(!view.gpu&&view.model===current,"Canvas fallback retains the same 3D morph presentation");
        view.dispose();check(!view.model.length&&!view.presentation,"view cleanup releases all morph resources");
    }finally{view.dispose();stage.remove();}
}
async function playgroundChecks(){
    const iframe=document.createElement("iframe");iframe.style="position:fixed;left:0;top:30px;width:1200px;height:800px";document.body.append(iframe);
    try{
        await new Promise(r=>{iframe.onload=r;iframe.src="../point-cloud-playground.html";});
        const doc=iframe.contentDocument;
        const lab=await iframe.contentWindow.eval(`import(${JSON.stringify(new URL("../js/local/pointCloudPlayground.js",import.meta.url).href)})`);
        const input=(id,value,type="input")=>{const el=doc.getElementById(`animated-${id}`);el.value=value;el.dispatchEvent(new Event(type,{bubbles:true}));};
        doc.querySelector('[data-creature="lumiraptor"]').click();await wait(()=>lab.view.animated?.clipName==="LumiWalk");
        for(const [field,value] of Object.entries(orbit3DDefaults))check(doc.getElementById(`animated-morph-${field}`).value===String(value),`playground initially displays approved 3D ${field}`);
        check(doc.getElementById("animated-return-enabled").checked&&doc.getElementById("animated-return-delay").value==="2"&&doc.getElementById("animated-return-duration").value==="1.5"&&!doc.getElementById("animated-return-controls").disabled,"bundled model enables approved Auto Return controls");
        check(lab.view.settings.glowIntensity===0.45&&lab.view.settings.count===3000&&lab.view.settings.motionMode==="auto"&&lab.view.settings.speed===0.3,"first Lumiraptor load applies the approved presentation");
        const pool=lab.view.model,orientation=JSON.stringify(lab.view.orientation);lab.view.configure({zoom:1.8,count:1000,glowIntensity:0.65,fov:55,distance:4.5,projection:"orthographic"});
        input("morph-duration","0.4");input("morph-stagger","0.04");
        doc.querySelector('[data-morph-creature="skywhale"]').click();await wait(()=>lab.view.animated?.clips.length===1);
        check(lab.view.model===pool&&lab.view.settings.zoom===1.8&&near(lab.view.orientation.x,JSON.parse(orientation).x)&&near(lab.view.orientation.z,JSON.parse(orientation).z),"playground morph preserves pool, manual framing and orientation");
        check(lab.view.settings.glowIntensity===0.57&&lab.view.settings.fov===55&&lab.view.settings.distance===4.5&&lab.view.settings.projection==="orthographic"&&lab.view.settings.motionMode==="auto"&&lab.view.settings.speed===0.3,"morph restores independent glow while preserving shared camera and continuous auto-rotation");
        await wait(()=>!lab.view.presentation.transition);lab.view.configure({count:2000});
        doc.querySelector('[data-morph-creature="lumiraptor"]').click();await wait(()=>lab.view.animated?.clipName==="LumiWalk"&&!lab.view.presentation.transition);
        check(lab.view.settings.count===1000&&lab.view.settings.glowIntensity===0.65&&lab.view.model===pool,"independent creature count edits restore through the reverse morph");
        check(!doc.getElementById("animated-cycle-enabled").checked,"automatic cycle is opt-in");
        const cycle=doc.getElementById("animated-cycle-enabled");cycle.checked=true;cycle.dispatchEvent(new Event("change"));
        if(lab.view.motion.matches){check(!lab.view.cycle.enabled,"playground refuses automatic cycling under reduced motion");}
        else{
            lab.view.cycle.update(8);await wait(()=>lab.view.animated?.clips.length===1);
            check(lab.view.model===pool&&lab.view.settings.count===2000,"automatic preview morphs to the alternate creature with its independent settings");
            doc.getElementById("animated-cycle-pause").click();await wait(()=>!lab.view.presentation.transition);const source=lab.view.animated;lab.view.cycle.update(30);
            check(lab.view.cycle.paused&&lab.view.animated===source,"explicit cycle pause keeps manual inspection stable");
            lab.view.cycle.configure({paused:false});lab.view.resetView();check(lab.view.cycle.paused,"Reset View pauses automatic cycling immediately");
        }
        input("return-delay","0.5","change");input("return-duration","0.8","change");
        check(lab.view.orientationRecovery.settings.idleDelay===0.5&&lab.view.orientationRecovery.settings.duration===0.8,"playground recovery timing stays adjustable");
        lab.view.configure({motionMode:"manual",speed:0.6,zoom:1.8});
        const next=lab.view.animated.clipName==="LumiWalk"?"skywhale":"lumiraptor";
        doc.querySelector(`[data-morph-creature="${next}"]`).click();await wait(()=>lab.view.animated.clipName===creaturePresets[next].clip&&!lab.view.presentation.transition);
        check(lab.view.settings.motionMode==="manual"&&lab.view.settings.speed===0.6&&lab.view.settings.zoom===1.8,"creature morph respects explicit Manual mode and edited shared speed/camera");
        const current=lab.view.animated.clipName==="LumiWalk"?"lumiraptor":"skywhale";
        doc.getElementById("cloud-controls").dispatchEvent(new Event("reset",{cancelable:true}));
        check(lab.view.settings.glowIntensity===creaturePresets[current].appearance.glowIntensity&&lab.view.settings.glowRadius===creaturePresets[current].appearance.glowRadius&&lab.view.settings.count===3000&&lab.view.settings.speed===0.3&&lab.view.settings.motionMode==="auto","Reset restores the selected creature's approved appearance and motion");
        check(lab.view.orientationRecovery.settings.enabled&&lab.view.orientationRecovery.settings.idleDelay===2&&lab.view.orientationRecovery.settings.duration===1.5&&doc.getElementById("animated-morph-duration").value==="1.8"&&doc.getElementById("animated-morph-flare").value==="1.65","Reset restores approved 3D choreography and Auto Return controls");
    }finally{iframe.remove();}
}
async function windowChecks(){
    const iframe=document.createElement("iframe");iframe.style="position:fixed;left:0;top:30px;width:1200px;height:800px";document.body.append(iframe);
    try{
        await new Promise(r=>{iframe.onload=r;iframe.src="../index.html?boot=off&cloud=preview";});const doc=iframe.contentDocument;
        await wait(()=>doc.querySelector('[aria-controls="app-cloud-preview-0"]'));
        const {pointCloudPreviewViews}=await iframe.contentWindow.eval(`import(${JSON.stringify(new URL("../js/local/pointCloudWindow.js",import.meta.url).href)})`);
        const {view,entry}=pointCloudPreviewViews[0];entry.launcher.click();await wait(()=>entry.preview.opacity===1);
        await view.loadGLB(creaturePresets.lumiraptor.url,{appearance:creaturePresets.lumiraptor.appearance,material:creaturePresets.lumiraptor.material});
        await wait(()=>view.gpu?.model===view.model||view.backendError);const pool=view.model;
        await view.loadGLB(creaturePresets.skywhale.url,{morph:true,appearance:creaturePresets.skywhale.appearance,material:creaturePresets.skywhale.material,choreography:{...orbit3DDefaults,duration:3}});
        entry.preview.panel.querySelector('[data-window-action="maximize"]').click();await wait(()=>entry.preview.panel.dataset.fullscreen==="full");
        check(view.model===pool&&view.presentation.progress>0,"real fullscreen advances 3D choreography without replacing the presentation");
        entry.preview.panel.querySelector('[data-window-action="maximize"]').click();await wait(()=>!entry.preview.panel.dataset.fullscreen);
        const progress=view.presentation.progress;iframe.style.width="1000px";iframe.style.height="700px";
        await wait(()=>entry.preview.opacity===1&&view.visible);
        check(view.model===pool&&view.presentation.progress>=progress,"browser resize retains model-space morph state while the desktop rebuilds its grid");
        view.configure({motionMode:"auto",speed:0.3});view.configureAutoReturn({x:Math.PI/180,y:84*Math.PI/180,z:0});view.inspectOrientation();
        entry.preview.panel.querySelector('[data-window-action="minimize"]').click();await frame();await frame();const hidden=view.presentation.progress;
        const recoveryTime=view.orientationRecovery.state.elapsed;
        for(let i=0;i<15;i++)await frame();check(view.presentation.progress===hidden,"real minimize pauses the morph timeline");
        check(view.orientationRecovery.state.elapsed===recoveryTime,"real minimize pauses orientation recovery without a private timer");
        entry.launcher.click();await wait(()=>view.visible);check(view.model===pool,"restore keeps the same morph pool");
        view.inspectOrientation();
        entry.preview.panel.querySelector('[data-window-action="close"]').click();await wait(()=>!view.visible);
        const closed=view.presentation.progress;for(let i=0;i<10;i++)await frame();check(view.presentation.progress===closed,"real close suspends decorative 3D motion");
        check(view.orientationRecovery.pending&&view.orientationRecovery.state.elapsed===0,"real close retains the paused inspection delay");
        entry.launcher.click();await wait(()=>view.visible);check(view.model===pool,"reopening retains the interrupted model-space presentation");
    }finally{iframe.remove();}
}
try{recoveryChecks();logicChecks();await cycleChecks();await rasterChecks();await realChecks();await playgroundChecks();await windowChecks();clearAnimatedAssetCache();document.getElementById("result").textContent=`PASS (${checks.length})\n${checks.join("\n")}`;}
catch(e){document.getElementById("result").textContent=`FAIL: ${e.stack}\nPassed: ${checks.join("\n")}`;}
