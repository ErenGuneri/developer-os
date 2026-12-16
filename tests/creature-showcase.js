const iframe=document.querySelector("iframe"),checks=[];
const check=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
const frame=()=>new Promise(r=>requestAnimationFrame(r));
const wait=async(fn,label)=>{const end=performance.now()+15000;while(performance.now()<end){if(fn())return;await frame();}throw Error(label??"Production fixture timeout");};
const near=(a,b,e=1e-7)=>Math.abs(a-b)<e;
let doc,app,pi,sc,v,advance;
const button=name=>doc.querySelector(`#app-projects [data-window-action="${name}"]`);
const step=seconds=>{for(let t=0;t<seconds-1e-8;t+=0.05)advance(Math.min(0.05,seconds-t));};
async function load(){
    await new Promise(r=>{iframe.onload=r;iframe.src="../index.html?boot=off";});doc=iframe.contentDocument;
    await wait(()=>doc.querySelector('[aria-controls="app-projects"]'));
    app=doc.querySelector(".projects-app");
    pi=(await iframe.contentWindow.eval(`import(${JSON.stringify(new URL("../js/apps/projects/ProjectsApplication.js",import.meta.url).href)})`)).projectsInstances.get(app);sc=pi.showcase;
    doc.querySelector('[aria-controls="app-projects"]').click();await wait(()=>!doc.querySelector("#app-projects").inert);
}
async function asynchronousChecks(){
    await load();
    let release;const gate=new Promise(r=>release=r),prepare=sc.prepared.bind(sc);
    sc.prepared=async key=>{await gate;return prepare(key);};
    pi.network.nodes.get("space-odyssey").button.click();await wait(()=>sc.modules);
    doc.querySelectorAll(".projects-view")[1].click();pi.explorer.element.querySelectorAll(".projects-row")[2].click();release();
    await wait(()=>!sc.loading);
    check(!sc.view&&doc.querySelector(".projects-intro h3").textContent==="HANG OUT","navigation invalidates an obsolete asynchronous load without replacing unrelated content");
    pi.explorer.element.querySelectorAll(".projects-row")[0].click();await wait(()=>sc.phase==="model");
    check(sc.host.querySelectorAll("canvas.projects-creature-canvas").length===1,"return after a stale load creates exactly one presentation canvas");sc.dispose();
    await load();sc.prepared=async()=>{throw Error("Simulated unavailable asset");};
    pi.network.nodes.get("space-odyssey").button.click();await wait(()=>sc.error&&!pi.camera.active);
    check(!sc.view&&pi.network.nodes.get("space-odyssey").artwork.style.visibility!=="hidden"&&doc.querySelector(".projects-intro h3").textContent==="Space Odyssey","failed asset preparation retains the lightweight visual and accessible detail content");
    doc.querySelector(".projects-back").click();await wait(()=>!pi.camera.active&&!pi.state.networkDetail);
    check(!sc.wanted,"asset failure never blocks return navigation");sc.dispose();
}
try {
    await load();
    const resources=()=>iframe.contentWindow.performance.getEntriesByType("resource").filter(p=>/\.glb|three\.module/.test(p.name));
    check(!resources().length&&!sc.view,"desktop and Network overview allocate no GLB, Three module, or creature renderer");
    check(pi.network.nodes.get("space-odyssey").artwork.querySelectorAll("circle").length===320,"Network has a lightweight recognizable baked creature representation");
    pi.network.nodes.get("hang-out").button.click();await wait(()=>!pi.camera.active);
    check(!resources().length&&!sc.view,"unrelated project detail never initializes animated rendering");
    doc.querySelector(".projects-back").click();await wait(()=>!pi.camera.active&&!pi.state.networkDetail);
    const {boot}=await iframe.contentWindow.eval(`import(${JSON.stringify(new URL("../js/main.js",import.meta.url).href)})`);
    const entry=boot.connections.manager.stack.find(e=>e.preview.panel.id==="app-projects");
    entry.preview.resizeTo(640,410);
    pi.network.nodes.get("space-odyssey").button.click();
    check(doc.querySelector(".projects-intro h3").textContent==="Space Odyssey","project content becomes available without waiting for creature preparation");
    if(!iframe.contentWindow.matchMedia("(prefers-reduced-motion: reduce)").matches){
        await wait(()=>pi.camera.p>0.1&&pi.camera.active);
        check(pi.network.world.style.transform!=="none"&&pi.network.nodes.get("space-odyssey").artwork.style.visibility!=="hidden","whole Network camera and selected symbol remain continuous during approach");
    }
    await wait(()=>sc.phase==="model"&&!sc.handoff,"production model and particle entry complete");v=sc.view;
    check(v.animated.clipName==="LumiWalk"&&v.model.activeCount===3000,"actual Space Odyssey starts with Lumiraptor/LumiWalk and approved point budget");
    check(v.settings.zoom===1.70&&sc.modules.creaturePresets.lumiraptor.appearance.zoom===1.45,
        "production-specific framing brings the creature closer while the playground preset stays unchanged");
    check(!sc.host.querySelector("button,input,select,output,progress")&&!sc.host.textContent.trim(),"production visual pane has only artwork and canvas, no controls or instructions");
    check(v.cycleInteraction==="temporary"&&v.orientationRecovery.settings.idleDelay===2,"production opts into temporary inspection and the existing Auto Return");
    const pool=v.model,source=v.animated,reduced=v.motion.matches;
    advance=sc.update.bind(sc);sc.update=()=>{};
    const resize=async(width,height,expected)=>{
        entry.preview.moveTo(entry.preview.workspace.x+17,entry.preview.workspace.y+17);
        entry.preview.resizeTo(width,height);
        await wait(()=>{advance(0);return expected(v.width);},`manual-size pane measurement for ${width}×${height}`);
    };
    if(!reduced){
        const before=new Map(v.project().map(p=>[p.id,{x:p.x,y:p.y}]));sc.startHandoff(false);
        const handoff=sc.handoff;handoff.progress=0;handoff.paint();
        const svg=handoff.artwork.getBoundingClientRect(),canvas=v.canvas.getBoundingClientRect(),sx=v.width/canvas.width,sy=v.height/canvas.height;
        check(v.project().every(p=>near(p.x,(svg.x+handoff.dots[p.id].svgX*svg.width-canvas.x)*sx,1e-4)&&near(p.y,(svg.y+handoff.dots[p.id].svgY*svg.height-canvas.y)*sy,1e-4)),"particle handoff begins at the exact projected SVG dot centers in the existing pool");
        handoff.progress=1;handoff.paint();
        check(v.project().every(p=>near(p.x,before.get(p.id).x)&&near(p.y,before.get(p.id).y)),"particle handoff ends at the exact frozen creature projection with no pose jump");
        handoff.restore();sc.handoff=null;sc.phase="model";
    }
    if(reduced){
        const pose=JSON.stringify(v.orientation),time=source.time;step(30);
        check(!v.cycle.enabled&&!v.presentation.transition&&JSON.stringify(v.orientation)===pose&&source.time===time,"reduced motion uses a static pose without decorative camera/rotation/cycling");
    } else {
        const preference=v.motion,preferenceTime=v.animated.time;v.motion={matches:true};step(0.1);
        const held=v.animated.time===preferenceTime&&!v.cycle.enabled;v.motion=preference;step(0.05);
        check(held&&v.cycle.enabled,"live reduced-motion changes hold a static pose and resume production cycling when disabled");
        v.cycle.elapsed=3.1;v.orientation.x=1;v.orientation.z=0.4;v.orientationRecovery.interact(true);v.drag={id:7,time:0,capture:v.canvas};
        const time=source.time,yaw=v.orientation.y;step(1);
        check(near(v.cycle.elapsed,3.1)&&!v.cycle.paused&&source.time!==time&&v.orientation.y===yaw,"drag preserves exact accumulated dwell, continues skeletal playback and suspends automatic yaw");
        v.endDrag(null,true);step(1.9);
        check(near(v.cycle.elapsed,3.1)&&v.orientation.x===1,"release holds orientation and dwell for two seconds");
        v.inspectOrientation();step(1.9);check(near(v.cycle.elapsed,3.1),"repeated interaction restarts inspection delay without resetting accumulated dwell");
        step(0.2);check(v.cycle.elapsed>3.1&&v.cycle.elapsed<3.3&&v.orientation.x<1,"dwell resumes from its previous elapsed value as recovery begins");
        step(1.5);check(near(v.orientation.x,Math.PI/180)&&v.orientation.z===0&&v.orientation.y!==yaw,"recovery restores approved tilt/roll and preserves a smoothly advanced yaw phase");
        await wait(()=>sc.sources.size===2,"opportunistic next-creature preparation");
        const preparedSky=sc.sources.get("skywhale");let geometry;
        v.cycle.elapsed=7.99;step(0.02);await wait(()=>sc.pending);
        v.inspectOrientation();step(1);
        check(v.animated===source&&!v.presentation.transition&&sc.pending,"prepared pending selection cannot replace the model while inspection is active");
        button("minimize").click();await wait(()=>!v.visible);step(3);
        doc.querySelector('[aria-controls="app-projects"]').click();await wait(()=>v.visible);
        check(sc.pending&&v.cycle.pending&&v.animated===source,"minimize/restore retains a pending cycle request without committing it or losing inspection progress");
        await wait(()=>{advance(0);return v.gpu||v.backendError;});geometry=v.gpu?.points.geometry;
        step(1.05);await frame();step(0.01);await frame();
        await wait(()=>v.presentation.transition,"production automatic morph starts");
        const transition=v.presentation.transition;check(near(transition.duration,2.3)&&v.animated===preparedSky,"production uses the approved duration plus stagger and reuses its prepared source");
        v.drag={id:7,time:0,capture:v.canvas};v.orientationRecovery.interact(true);const p=v.presentation.progress;step(0.6);
        check(v.presentation.transition===transition&&v.presentation.progress>p&&v.model===pool,"drag never pauses, restarts or cancels an active 3D creature morph");
        await resize(1040,840,w=>w>=432);
        step(0.1);
        check(v.presentation.transition===transition&&v.settings.count===3000&&v.presentation.progress>p,
            "growing the real pane during Orbit queues new slots without changing its assignment or clock");
        v.endDrag(null,true);step(1.7);
        check(!v.presentation.transition&&v.cycle.elapsed===0,"new creature dwell waits for actual morph completion and remaining inspection delay");
        const expandedCount=v.gpu?4500:3600;
        check(v.settings.count===expandedCount&&v.model===pool&&v.model[expandedCount-1].participation>0&&v.model[expandedCount-1].participation<1,
            "queued density fades in on the same pool after Orbit reaches its endpoint");
        step(0.2);check(v.cycle.elapsed===0,"interaction during morph gates the next creature's dwell");step(0.2);
        check(v.cycle.elapsed>0&&v.model.slice(0,3000).every(p=>near(p.rgb[0],176/255)&&near(p.glowRGB[2],1)),"Skywhale settles to its purple palette and dwell resumes during recovery");
        v.cycle.elapsed=7.99;step(0.02);await wait(()=>sc.pending);step(0.01);
        const reverse=v.presentation.transition;
        await resize(640,410,w=>w<300);
        step(0.4);
        check(reverse&&v.presentation.transition===reverse&&v.model.activeCount===expandedCount&&v.model[expandedCount-1].participation===0,
            "shrinking the pane fades its extra points during the original Orbit without cutting its working range");
        step(2);
        check(v.model.activeCount===3000,"the completed reverse Orbit trims the inactive tail");
        check(v.animated===source&&sc.sources.size===2&&v.model===pool&&(!geometry||v.gpu.points.geometry===geometry),"reverse cycle reuses both prepared sources, one persistent pool and one GPU geometry");
        v.cycle.elapsed=7.99;step(0.02);await wait(()=>sc.pending);v.cycle.configure({paused:true});await wait(()=>!v.cycle.pending);
        v.inspectOrientation();step(4);
        check(v.cycle.paused&&v.animated===source&&!sc.pending&&v.cycle.elapsed>=8,"neutral cancellation retains elapsed dwell and recovery never overrides an explicit pending-cycle pause");
        v.cycle.configure({paused:false});v.cycle.elapsed=0;
    }
    const saved={time:v.animated.time,dwell:v.cycle.elapsed,progress:v.presentation.progress};
    Object.defineProperty(doc,"hidden",{configurable:true,value:true});doc.dispatchEvent(new iframe.contentWindow.Event("visibilitychange"));step(2);
    check(v.animated.time===saved.time&&v.cycle.elapsed===saved.dwell&&v.presentation.progress===saved.progress&&!v.visible&&!v.gpu,"browser visibility notification releases GPU and suspends all clocks");
    delete doc.hidden;doc.dispatchEvent(new iframe.contentWindow.Event("visibilitychange"));
    button("minimize").click();await wait(()=>!v.visible);
    check(!v.gpu,"minimize releases GPU through lifecycle notification even with stopped app callbacks");step(2);
    check(v.animated.time===saved.time&&v.cycle.elapsed===saved.dwell&&v.presentation.progress===saved.progress,"minimized skeleton, dwell and morph clocks preserve elapsed progress");
    doc.querySelector('[aria-controls="app-projects"]').click();await wait(()=>v.visible);step(0.01);
    check(v.model===pool,"restore retains the existing presentation without hidden-time catch-up");
    await wait(()=>{advance(0);return v.gpu||v.backendError;},"restored renderer decision");
    step(0.5);
    const normalCount=v.model.activeCount, bindingPrefix=Array.from(v.presentation.map.slice(0,normalCount));
    await resize(1040,840,w=>w>=432);
    step(0.05);
    const expectedLargeCount=v.gpu?4500:3600;
    const lastLargePoint=v.model[expectedLargeCount-1];
    check(v.model.activeCount===expectedLargeCount&&v.model===pool&&bindingPrefix.every((id,i)=>v.presentation.map[i]===id)&&
        (reduced?lastLargePoint.participation===1:lastLargePoint.participation>0&&lastLargePoint.participation<1),
        "large manual resize extends the existing sample bindings with smooth participation");
    step(0.5);
    const largeCount=v.model.activeCount;
    await resize(1000,820,w=>w<426&&w>408);
    step(0.5);
    check(v.model.activeCount===largeCount&&v.model[largeCount-1].participation===1,
        "resizing back inside the hysteresis band retains the current density");
    button("maximize").click();
    await wait(()=>{advance(0);return doc.querySelector("#app-projects").dataset.fullscreen==="full"&&v.width>=552;},"fullscreen pane measurement");
    step(0.5);
    const expectedFullCount=!v.gpu?3900:v.width*v.height*v.dpr**2>2_000_000?6400:8000;
    check(v.model===pool&&v.model.activeCount>largeCount&&v.model.activeCount===expectedFullCount&&v.animated.activeCount===v.model.activeCount,
        "actual fullscreen increases density within the backend budget and keeps one pool");
    const fullCount=v.model.activeCount;
    button("maximize").click();
    await wait(()=>{advance(0);return !doc.querySelector("#app-projects").dataset.fullscreen&&v.width<426;},"restored pane measurement");
    step(0.15);
    check(reduced?v.model.activeCount<fullCount:v.model.activeCount===fullCount&&v.model[fullCount-1].participation<1,
        "restoring the window fades excess fullscreen slots before cutting the draw range");
    step(0.45);
    check(v.model.activeCount===largeCount&&v.model[fullCount-1].participation===0,
        "outgoing density slots stop participating after their fade");
    await resize(640,410,w=>w<300);
    step(0.5);
    check(v.model.activeCount===normalCount&&bindingPrefix.every((id,i)=>v.presentation.map[i]===id),
        "returning to normal density preserves the exact active surface binding prefix");
    iframe.style.width="1100px";iframe.style.height="760px";await frame();await frame();step(0.05);
    check(v.model===pool,"browser resize preserves the model-space showcase");
    button("close").click();await wait(()=>!v.visible);const closed=v.animated.time;step(3);
    check(v.animated.time===closed&&!v.gpu,"close suspends animation and releases the unused context");
    doc.querySelector('[aria-controls="app-projects"]').click();await wait(()=>v.visible);step(0.05);
    check(v.model===pool,"reopen retains presentation state");
    v.canvas.style.transform="translateX(4000px)";await wait(()=>!v.intersecting);const offscreen=v.animated.time;step(1);
    check(v.animated.time===offscreen&&!v.gpu,"actual offscreen intersection suspends clocks and releases the unused renderer");
    v.canvas.style.transform="";await wait(()=>v.intersecting);step(0.05);
    doc.querySelectorAll(".projects-view")[1].click();await frame();step(0.05);
    check(pi.state.view==="explorer"&&sc.view===v&&v.model===pool,"Explorer accesses the same shared ProjectDetail showcase");
    pi.explorer.element.querySelectorAll(".projects-row")[1].click();await frame();
    check(!sc.wanted&&!v.visible&&!v.gpu,"selecting another project stops all showcase work and releases GPU resources");
    pi.explorer.element.querySelectorAll(".projects-row")[0].click();await wait(()=>v.visible);step(1);
    check(v.model===pool&&sc.phase==="model","returning to Space Odyssey reuses its retained presentation");
    if(!reduced){
        doc.querySelectorAll(".projects-view")[0].click();doc.querySelector(".projects-back").click();step(0.2);
        doc.querySelectorAll(".projects-view")[1].click();step(1);
        check(!sc.returned&&pi.state.view==="explorer"&&sc.phase==="model"&&!pi.camera.active,"switching to Explorer interrupts a pending Network return without stale navigation");
    }
    if(!reduced){
        await wait(()=>{advance(0);return v.gpu||v.backendError;});
        if(v.gpu){v.gpu.renderer.forceContextLoss();await wait(()=>v.backendError);step(0.05);check(v.model===pool&&v.activeRenderer==="canvas","context loss preserves the showcase and falls back to Canvas");}
    }
    doc.querySelectorAll(".projects-view")[0].click();await frame();
    doc.querySelector(".projects-back").click();
    if(!reduced){check(sc.handoff?.goal===0,"return to Network begins with the current creature particle handoff");step(1);}
    await wait(()=>!pi.camera.active&&!pi.state.networkDetail);
    check(pi.network.world.style.transform===""&&!sc.wanted&&!v.visible&&pi.network.nodes.get("space-odyssey").artwork.style.visibility!=="hidden","reverse camera restores exact overview identity and the lightweight node without a duplicate model");
    sc.dispose();check(v.disposed&&sc.sources.size===0&&!sc.host.querySelector("canvas"),"disposal releases both prepared sources, renderer, observers and canvas");
    await asynchronousChecks();
    document.getElementById("result").textContent=`PASS (${checks.length})\n${checks.join("\n")}`;
}catch(error){document.getElementById("result").textContent=`FAIL: ${error.stack}\nPassed: ${checks.join("\n")}`;}
