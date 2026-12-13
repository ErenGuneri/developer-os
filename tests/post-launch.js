const frame=document.querySelector('iframe'),checks=[];
const check=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
const tick=()=>new Promise(r=>requestAnimationFrame(r));
const wait=async(fn,label)=>{const end=performance.now()+15000;while(performance.now()<end){if(fn())return;await tick();}throw Error(label??'Post-launch timeout');};
async function load(url){await new Promise(r=>{frame.onload=r;frame.src=url;});return frame.contentDocument;}
async function module(name){return frame.contentWindow.eval(`import(${JSON.stringify(new URL('../js/'+name,import.meta.url).href)})`);}
function exclusive(engine){
    const seen=new Map();
    for(const shape of engine.shapes.values())for(const p of [...(shape.active?shape.members:[]),...(shape.recruitment?.incoming.keys()??[]),...shape.returning.keys()]){
        if(engine.particleOwners.get(p)!==shape||seen.has(p)&&seen.get(p)!==shape)return false;seen.set(p,shape);
    }
    return true;
}
async function recruitmentChecks(){
    const doc=await load('../playground.html'),win=frame.contentWindow;
    const lab=await module('playground/main.js'),config=await module('engine/DynamicParticleRecruitment.js');
    const {engine,windowManager:manager}=lab,{recruitmentSettings:settings,dynamicRecruitmentDefaults:defaults,configureDynamicRecruitment:configure}=config;
    const mode=doc.getElementById('window-particle-mode');
    check(mode.value==='settled'&&[...mode.options].map(o=>o.value).join()==='persistent,dynamic,real-time,settled','playground starts Settled and retains all three original comparison modes');
    mode.value='dynamic';mode.dispatchEvent(new win.Event('change'));
    check(defaults.intervalSeconds===0.045&&defaults.movementThreshold===7&&defaults.minimumHomeDistance===28&&defaults.minimumImprovement===12&&defaults.searchRadius===42&&defaults.targetsPerPass===64&&defaults.replacementsPerPass===10&&defaults.maxConcurrentReplacements===32&&defaults.joinDistance===14&&defaults.fadeInSeconds===0.075,'all original Dynamic algorithm defaults are unchanged');
    check(doc.getElementById('dynamic-intervalSeconds').value==='45'&&doc.getElementById('dynamic-fadeInSeconds').value==='75'&&doc.querySelectorAll('#dynamic-recruitment-fields input').length===10,'shared controls initialize from actual defaults with milliseconds displayed');
    doc.getElementById('window-a-open').click();doc.getElementById('window-b-open').click();
    await wait(()=>manager.stack.every(e=>e.preview.opacity===1),'playground windows reveal');
    const [a,b]=manager.stack,shape=engine.shapes.get(a.preview.panel.id),pool=engine.particles,ids=pool.slice(),state=shape.recruitment;
    a.preview.moveTo(a.preview.geometry.x+40,a.preview.geometry.y+20);engine.update(1/60);
    const snapshot=pool.map(p=>[p.x,p.y,p.velocityX,p.velocityY]);
    check(pool.some(p=>p.velocityX||p.velocityY),'live-edit fixture includes moving particles with nonzero velocity');
    const edits={intervalSeconds:80,movementThreshold:11,minimumHomeDistance:40,minimumImprovement:16,searchRadius:60,targetsPerPass:32,replacementsPerPass:8,maxConcurrentReplacements:16,joinDistance:18,fadeInSeconds:150};
    for(const [key,value] of Object.entries(edits)){const input=doc.getElementById('dynamic-'+key);input.value=value;input.dispatchEvent(new win.Event('input',{bubbles:true}));}
    check(engine.particles===pool&&pool.every((p,i)=>p===ids[i]&&p.x===snapshot[i][0]&&p.y===snapshot[i][1]&&p.velocityX===snapshot[i][2]&&p.velocityY===snapshot[i][3])&&shape.recruitment===state,'live tuning preserves pool identities, positions, velocities and existing recruitment state');
    check(settings.intervalSeconds===0.08&&settings.fadeInSeconds===0.15&&settings.searchRadius===60&&settings.targetsPerPass===32,'control units map live into existing Dynamic settings');
    let copied;
    Object.defineProperty(win.navigator,'clipboard',{configurable:true,value:{writeText:async text=>{copied=text;}}});doc.getElementById('dynamic-copy').click();await tick();
    const preset=JSON.parse(copied);check(preset.schema===1&&preset.mode==='dynamic'&&preset.settings.intervalSeconds===0.08&&JSON.stringify(preset.settings)===JSON.stringify(settings),'Copy Preset captures complete tuned engine-unit JSON');
    Object.defineProperty(win.navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied');}}});doc.getElementById('dynamic-copy').click();await tick();
    const text=doc.getElementById('dynamic-preset-output');check(!doc.getElementById('dynamic-preset-fallback').hidden&&text.selectionStart===0&&text.selectionEnd===text.value.length&&text.value===copied,'clipboard denial provides selected, accurate JSON without losing tuning');
    let rejected=false;try{configure({movementThreshold:19,targetsPerPass:Infinity});}catch{rejected=true;}
    check(rejected&&settings.movementThreshold===11,'invalid or unbounded settings are rejected atomically');
    let invalidKeys=0;for(const patch of [{toString:1},{targetsPerPass:1.5}])try{configure(patch);}catch{invalidKeys++;}
    check(invalidKeys===2,'inherited/unknown keys and fractional work budgets are rejected');
    mode.value='persistent';mode.dispatchEvent(new win.Event('change'));doc.getElementById('dynamic-reset').click();
    check(mode.value==='persistent'&&JSON.stringify(settings)===JSON.stringify(defaults)&&engine.particles===pool,'Reset Defaults restores original values without changing comparison mode or regenerating the pool');
    check(doc.getElementById('dynamic-intervalSeconds').value==='45'&&JSON.parse(text.value).settings.fadeInSeconds===0.075,'reset synchronizes slider outputs and shareable JSON');
    mode.value='real-time';mode.dispatchEvent(new win.Event('change'));const realtime=shape.realTimeRecruitment;
    configure({searchRadius:60});check(shape.realTimeRecruitment===realtime&&!shape.recruitment&&a.preview.recruitmentMode==='real-time','Dynamic edits do not reset or replace Real-Time recruitment');
    mode.value='dynamic';mode.dispatchEvent(new win.Event('change'));check(settings.searchRadius===60&&shape.recruitment&&a.preview.recruitmentMode==='dynamic','switching comparisons retains the tuned Dynamic preset');
    configure(defaults);
    // Deterministic movement through the same live window APIs; stop only automatic engine stepping.
    const update=engine.update.bind(engine);engine.update=()=>{};
    try{
        let workBounded=true,ownership=true,handoffs=0;
        for(const speed of [2,85])for(let i=0;i<24;i++){
            a.preview.moveTo(80+(i%5)*speed,65+(i%4)*speed);b.preview.moveTo(110+(i%5)*speed,90+(i%4)*speed);
            for(const entry of [a,b]){const s=engine.shapes.get(entry.preview.panel.id),before=new Set(s.recruitment.incoming.keys()),cursor=s.recruitment.cursor;update(0.05);manager.update(0.05);
                const added=[...s.recruitment.incoming.keys()].filter(p=>!before.has(p)).length;handoffs+=added;
                workBounded&&=added<=settings.replacementsPerPass&&s.recruitment.incoming.size<=settings.maxConcurrentReplacements&&((s.recruitment.cursor-cursor+s.members.length)%s.members.length)<=settings.targetsPerPass;
            }
            ownership&&=exclusive(engine);
        }
        check(handoffs>0&&workBounded,'slow/fast overlapping drags exercise bounded scans and smooth replacement budgets');
        check(ownership&&engine.particles===pool&&pool.every((p,i)=>p===ids[i]),'slow/fast overlapping drags preserve exclusive ownership and immutable pool identities');
        a.preview.resizeTo(680,390);b.preview.resizeTo(480,300);for(let i=0;i<30;i++)update(0.05);
        check(exclusive(engine)&&engine.particles===pool,'resizing both Dynamic windows preserves ownership and pool');
        configure({fadeInSeconds:0.4});a.preview.moveTo(a.preview.geometry.x+150,a.preview.geometry.y+60);update(0.05);
        const active=engine.shapes.get(a.preview.panel.id).recruitment;const incoming=[...active.incoming.keys()];configure({maxConcurrentReplacements:1});
        check(incoming.length>0&&incoming.every(p=>active.incoming.has(p)),'lowering the concurrent cap keeps already-started handoffs intact');
        for(let i=0;i<60;i++)update(0.05);check(active.incoming.size<=1&&exclusive(engine),'lower concurrent cap bounds new work while prior handoffs finish');configure(defaults);
        const free=pool.filter(p=>!engine.particleOwners.has(p));check(engine.formShape('availability-reserve',free.map(p=>({x:p.homeX,y:p.homeY})),{candidates:free}),'limited-availability fixture reserves remaining free particles through the engine');
        const reserve=new Set(engine.getShapeParticles('availability-reserve'));a.preview.moveTo(a.preview.geometry.x-100,a.preview.geometry.y-50);for(let i=0;i<10;i++)update(0.05);
        check(exclusive(engine)&&[...reserve].every(p=>engine.particleOwners.get(p)?.id==='availability-reserve'),'starved Dynamic windows do not steal another shape or exceed particle availability');
    }finally{engine.update=update;configure(defaults);}
}
async function launcherChecks(){
    let doc=await load('../index.html?boot=off');let {boot}=await module('main.js');let manager=boot.connections.manager;
    const a=manager.stack.find(e=>e.preview.panel.id==='app-projects'),b=manager.stack.find(e=>e.preview.panel.id==='app-about');
    check(manager.launcherToggle&&a.preview.recruitmentMode==='settled','production enables launcher toggling and defaults to approved Settled recruitment');
    a.launcher.click();await wait(()=>a.preview.opacity===1&&!a.preview.panel.inert);const geometry=JSON.stringify(a.preview.geometry);
    check(a.preview.isOpen&&manager.activeWindow===a&&doc.activeElement===a.preview.panel,'closed launcher opens and focuses its existing window');
    b.launcher.click();await wait(()=>b.preview.opacity===1);a.launcher.click();
    check(a.preview.isOpen&&manager.activeWindow===a&&JSON.stringify(a.preview.geometry)===geometry,'open inactive launcher brings the existing window forward without changing geometry');
    const outline=boot.outlines.entries.find(e=>e.button===a.launcher),outlineMembers=boot.engine.getShapeParticles(outline.id);
    const connection=boot.connections.entries.find(e=>e.windowEntry===a);
    check(boot.connections.settings.style==='straight'&&boot.connections.settings.renderMode==='solid'&&
        !boot.engine.shapes.has(connection.id),'production uses Straight/Solid without recruiting grid particles');
    a.launcher.click();
    check(!a.preview.isOpen&&a.minimized&&manager.activeWindow===b&&doc.activeElement===a.launcher,'open active launcher minimizes and focuses the launcher while another window becomes active');
    await wait(()=>connection.progress===0);check(a.launcher.dataset.outlined==='true'&&boot.engine.getShapeParticles(outline.id).every((p,i)=>p===outlineMembers[i]),'launcher minimization retracts connection and retains exact minimized outline identities');
    a.launcher.click();await wait(()=>!a.preview.panel.inert&&a.preview.opacity===1);
    check(a.preview.isOpen&&!a.minimized&&manager.activeWindow===a&&JSON.stringify(a.preview.geometry)===geometry,'minimized launcher restores geometry and focus');
    for(let i=0;i<20;i++)a.launcher.click();await wait(()=>a.preview.opacity===1&&!a.preview.panel.inert);
    check(a.preview.isOpen&&manager.activeWindow===a&&manager.stack.length===9&&doc.querySelectorAll('#app-projects').length===1&&exclusive(boot.engine),'repeated launcher toggles retain one instance per app and exclusive particles');
    a.preview.panel.querySelector('[data-window-action="close"]').click();check(a.launcher.dataset.windowState==='closed'&&!a.minimized,'close remains distinct from launcher minimization');a.launcher.click();await wait(()=>a.preview.opacity===1);
    manager.setRecruitment('dynamic');a.preview.moveTo(a.preview.geometry.x+60,a.preview.geometry.y+20);await tick();
    a.preview.panel.querySelector('[data-window-action="maximize"]').click();await wait(()=>a.preview.panel.dataset.fullscreen==='full');
    const shape=boot.engine.shapes.get(a.preview.panel.id),state=shape.recruitment,held=JSON.stringify([state.cursor,state.remaining,[...state.incoming.values()].map(h=>h.glow)]);
    a.launcher.click();b.launcher.click();for(let i=0;i<8;i++)await tick();
    check(a.preview.isOpen&&b.preview.isOpen&&manager.activeWindow===a&&shape.recruitmentPaused&&JSON.stringify([state.cursor,state.remaining,[...state.incoming.values()].map(h=>h.glow)])===held,'fullscreen isolates launcher clicks and suspends Dynamic scans/handoffs');
    a.preview.panel.querySelector('[data-window-action="maximize"]').click();await wait(()=>!a.preview.panel.dataset.fullscreen);
    check(!shape.recruitmentPaused&&exclusive(boot.engine),'fullscreen restore resumes the same Dynamic recruitment state safely');
    doc=await load('../index.html?boot=preview');({boot}=await module('main.js'));manager=boot.connections.manager;
    if(frame.contentWindow.matchMedia('(prefers-reduced-motion: reduce)').matches){
        check(!boot.active&&manager.stack.every(e=>!e.preview.isOpen),'reduced-motion boot remains immediate without activating launchers');
    }else{
        await wait(()=>boot.active);for(const e of manager.stack)e.launcher.click();
        check(manager.stack.every(e=>!e.preview.isOpen)&&doc.getElementById('desktop-launcher').inert,'boot isolation rejects stale/programmatic launcher activation');
    }
    boot.finish('fixture-complete');const first=manager.stack[0];first.launcher.click();check(first.preview.isOpen,'launcher activation works normally after boot completes');
}
try{await recruitmentChecks();await launcherChecks();document.getElementById('result').textContent=`PASS (${checks.length})\n${checks.join('\n')}`;}
catch(error){document.getElementById('result').textContent=`FAIL: ${error.stack}\nPassed: ${checks.join('\n')}`;}
