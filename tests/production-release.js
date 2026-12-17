// Served by the task's validation-only HTTP overlay; neither fixture is published.
const frame=document.querySelector('iframe'),checks=[],prefix=new URLSearchParams(location.search).get('mount')??'';
const tick=()=>new Promise(r=>requestAnimationFrame(r));
const wait=async(fn,label)=>{const end=performance.now()+20000;while(performance.now()<end){if(fn())return;await tick();}throw Error(label??'Release timeout');};
const check=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
let doc,win,pi;
async function load(query=''){
    await new Promise(r=>{frame.onload=r;frame.src=prefix+'/index.html'+query;});doc=frame.contentDocument;win=frame.contentWindow;
    await wait(()=>doc.querySelector('[aria-controls="app-projects"]'));
    const main=await win.eval(`import(${JSON.stringify(prefix+'/js/main.js')})`);
    await wait(()=>main.boot?.state==='complete','approved release boot completes');
    pi=(await win.eval(`import(${JSON.stringify(prefix+'/js/apps/projects/ProjectsApplication.js')})`)).projectsInstances.get(doc.querySelector('.projects-app'));
}
try{
    await load();
    check(doc.querySelectorAll('.desktop-app').length===9,'released default boot completes with all nine production launchers');
    check(doc.title==='Developer OS — Eren Güneri'&&doc.querySelector('meta[name="description"]')&&doc.querySelector('link[rel="canonical"]').href==='https://erenguneri.com/','accurate title, description and canonical domain are present');
    const resourcePaths=()=>win.performance.getEntriesByType('resource').map(x=>new URL(x.name).pathname);
    check(!resourcePaths().some(p=>/\.glb|three\.module/.test(p)),'released desktop remains GLB/Three lazy');
    const launcher=doc.querySelector('[aria-controls="app-projects"]');
    const {boot}=await win.eval(`import(${JSON.stringify(prefix+'/js/main.js')})`);
    const {settledRecruitmentSettings:settings}=await win.eval(`import(${JSON.stringify(prefix+'/js/engine/SettledParticleRecruitment.js')})`);
    const manager=boot.connections.manager;
    const entry=manager.stack.find(item=>item.launcher===launcher);
    check(entry.preview.recruitmentMode==='settled'&&settings.pattern==='sequential'&&settings.settleDelay===0&&
        settings.intervalSeconds===0.015&&settings.targetsPerPass===128&&settings.replacementsPerPass===32&&
        settings.maxConcurrentReplacements===64&&settings.fadeInSeconds===0.05,'release uses approved Sequential + Fast Settled recruitment');
    launcher.click();await wait(()=>!doc.querySelector('#app-projects').inert&&entry.preview.opacity===1);
    check(entry.preview.panel.offsetWidth===800&&entry.preview.panel.offsetHeight===512,'released Projects opens at 800 × 512');
    const shape=boot.engine.shapes.get('app-projects');
    check(Boolean(shape?.settledRecruitment),'the released Projects window initializes Settled on open');
    const connection=boot.connections.entries.find(item=>item.windowEntry===entry);
    check(boot.connections.settings.style==='diagonal'&&boot.connections.settings.renderMode==='solid'&&
        !boot.engine.shapes.has(connection.id),'released default is Diagonal/Solid with no connection particles');
    const outline=boot.outlines.entries.find(item=>item.button===launcher);
    const outlineMembers=boot.engine.getShapeParticles(outline.id);
    launcher.click();await wait(()=>entry.minimized);
    const minimizedMembers=boot.engine.getShapeParticles(outline.id);
    check(outlineMembers.length>0&&minimizedMembers.length===outlineMembers.length&&
        minimizedMembers.every((particle,i)=>particle===outlineMembers[i]),'released launcher toggle minimizes and keeps its particle outline');
    launcher.click();await wait(()=>!entry.minimized&&!doc.querySelector('#app-projects').inert&&entry.preview.opacity===1);
    check(manager.stack.filter(item=>item.launcher===launcher).length===1,'released launcher restores the same Projects window');
    entry.preview.resizeTo(640,410);
    pi.network.nodes.get('space-odyssey').button.click();
    await wait(()=>pi.showcase.phase==='model','released Space Odyssey source and handoff load');
    const sc=pi.showcase,v=sc.view,pool=v.model,reduced=v.motion.matches;
    check(v.animated.clipName==='LumiWalk'&&v.model.activeCount===3000&&v.settings.zoom===1.70,'released showcase starts Lumiraptor with the new framing and the normal point count');
    check(!sc.host.querySelector('button,input,select,output,progress'),'release visual pane remains control-free');
    if(!reduced){
        v.cycle.elapsed=7.99;await wait(()=>v.animated.clipName==='rig.001|rig.001|rig.001Action'&&!v.presentation.transition,'released automatic forward Orbit');
        v.cycle.elapsed=7.99;await wait(()=>v.animated.clipName==='LumiWalk'&&!v.presentation.transition,'released automatic reverse Orbit');
        check(v.model===pool&&sc.sources.size===2,'both automatic directions retain one pool and two prepared sources');
        const update=sc.update.bind(sc);sc.update=()=>{};v.cycle.elapsed=3.2;v.drag={id:7,time:0,capture:v.canvas};v.orientationRecovery.interact(true);
        const time=v.animated.time;for(let i=0;i<4;i++)update(0.05);check(v.cycle.elapsed===3.2&&v.animated.time!==time,'released drag holds dwell while skeletal animation continues');
        v.endDrag(null,true);for(let i=0;i<38;i++)update(0.05);check(v.cycle.elapsed===3.2,'released two-second inspection preserves accumulated dwell');
        for(let i=0;i<34;i++)update(0.05);check(v.cycle.elapsed>3.2&&Math.abs(v.orientation.x-Math.PI/180)<1e-6,'released recovery resumes dwell without resetting yaw');sc.update=update;
    }else{const time=v.animated.time;await tick();await tick();check(!v.cycle.enabled&&v.animated.time===time,'released reduced motion keeps a static creature without cycle');}
    const maximize=entry.preview.panel.querySelector('[data-window-action="maximize"]');
    async function checkFullscreenDensity(gpuCount, canvasCount, label) {
        maximize.click();
        await wait(()=>{
            const count=v.gpu?(v.width*v.height*v.dpr**2>2_000_000?Math.min(gpuCount,6400):gpuCount):canvasCount;
            return entry.preview.panel.dataset.fullscreen==='full'&&v.model.activeCount===count&&v.model[count-1].participation===1;
        },`released ${label} fullscreen density`).catch(error=>{
            throw Error(`${error.message} at ${v.width}×${v.height} with ${v.model.activeCount} points (${v.activeRenderer})`);
        });
        check(v.model===pool,`released ${label} fullscreen reaches the viewport density limit in the same pool`);
        maximize.click();
        await wait(()=>!entry.preview.panel.dataset.fullscreen&&Math.min(v.width,v.height)<308&&
            v.model.activeCount===3000,`released ${label} normal density after restore`);
        check(v.model===pool,`released ${label} restore returns to 3,000 points in the same pool`);
    }
    await checkFullscreenDensity(8000,3900,'Network');
    doc.querySelectorAll('.projects-view')[1].click();await tick();
    check(pi.state.view==='explorer'&&pi.showcase.view===v,'released Explorer shares the same detail/showcase');
    doc.querySelector('#projects-tab-1').click();const credits=doc.querySelector('.projects-credits');
    check(credits?.textContent.includes('JUDE_ARTZZ_STUDIO')&&credits.textContent.includes('Original model by me.')&&credits.querySelector('a[href="https://creativecommons.org/licenses/by/4.0/"]')&&credits.querySelector('a[href*="e2353562fcfb42948941287f475c3afe"]'),'Development credits include author, model source, CC BY 4.0 and first-person contribution');
    check(doc.querySelector('.project-island input').value==='8565-4159-3688'&&
        doc.querySelectorAll('#projects-panel-1 section h4').length===6&&
        doc.querySelector('#projects-panel-2 .project-video button')&&!doc.querySelector('#projects-panel-2 iframe'),
        'Space Odyssey details include five systems, the copyable island code and a click-to-load trailer');
    check(resourcePaths().filter(p=>p.endsWith('.glb')).length=== (reduced?1:2),'release assets load from the local production tree');
    check(!win.__releaseErrors?.length,'no released page runtime/console errors');
    const manifest=await (await fetch(prefix+'/RELEASE.json')).json();
    check(manifest.sourceCommit.length===40&&manifest.files.length===99&&
        ['hacker','infiltrator'].every(id=>manifest.files.some(file=>file.path===`assets/models/two-man-job/${id}.dopc`&&file.bytes===156008)),
        'release records its exact source and both reviewed Two Man Job models');
    check(!doc.querySelector('[href*="mobile-playground"]') && (await fetch(prefix+'/mobile-playground.html')).ok,'direct mobile preview without desktop promotion');
    for(const file of ['CNAME','.nojekyll','THIRD_PARTY_ASSETS.md','vendor/three/r187/LICENSE','assets/models/space-odyssey/README.md'])check((await fetch(prefix+'/'+file)).ok,`production includes ${file}`);
    for(const file of ['tests/projects.html','point-cloud-playground.html','PROJECT_CONTEXT.md','AGENTS.md','scripts/release.mjs'])check((await fetch(prefix+'/'+file)).status===404,`production excludes ${file}`);
    await checkFullscreenDensity(6000,3600,'Explorer');
    if(v.gpu){v.gpu.renderer.forceContextLoss();await wait(()=>v.backendError&&!v.gpu);check(v.model===pool&&v.activeRenderer==='canvas','released context loss preserves the source and Canvas fallback');}
    check([...doc.querySelectorAll('.projects-node')].length===7, 'all seven projects ship');
    doc.querySelectorAll('.projects-explorer button')[3].click();
    doc.querySelector('#projects-tab-2').click();
    await wait(()=>doc.querySelector('.project-example output')?.textContent.includes('Next poll'), 'released Holocene example');
    check(doc.querySelector('.project-example input').type==='range', 'production loads the interactive example on demand');
    await load('?boot=off&ui=preview&particles=preview&cloud=preview');
    check(doc.querySelectorAll('.desktop-app').length===9&&!resourcePaths().some(p=>/windowPreview\.js|pointCloudWindow\.js/.test(p)),'production query flags cannot expose development preview routes');
    check(!win.__releaseErrors?.length,'mobile-sized and preview-flag release loads have no runtime errors');
    frame.style.width='390px';frame.style.height='844px';
    await new Promise(resolve=>{frame.onload=resolve;frame.src=prefix+'/';});
    await wait(()=>frame.contentDocument.querySelector('[data-id="projects"]'));
    check(!frame.contentDocument.querySelector('#dot-matrix')&&frame.contentWindow.location.pathname===prefix+'/',
        'narrow root initializes Mobile OS directly');
    check(!frame.contentDocument.querySelector('#toggle,#lab,#controls,template[data-mobile-lab]'),
        'production mobile root mounts no Design Lab');
    document.getElementById('result').textContent=`PASS (${checks.length})\n${checks.join('\n')}`;
}catch(error){document.getElementById('result').textContent=`FAIL: ${error.stack}\nPassed: ${checks.join('\n')}`;}
