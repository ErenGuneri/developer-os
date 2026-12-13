const frame=document.querySelector('iframe'),checks=[];
const check=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
const tick=()=>new Promise(r=>requestAnimationFrame(r));
const wait=async(fn,label)=>{const end=performance.now()+15000;while(performance.now()<end){if(fn())return;await tick();}throw Error(label);};
async function load(url){await new Promise(r=>{frame.onload=r;frame.src=url;});return frame.contentDocument;}
const module=name=>frame.contentWindow.eval(`import(${JSON.stringify(new URL('../js/'+name,import.meta.url).href)})`);
const exclusive=engine=>{const seen=new Set();for(const s of engine.shapes.values())for(const p of [...(s.active?s.members:[]),...(s.recruitment?.incoming.keys()??[]),...(s.settledRecruitment?.prepared.keys()??[]),...s.returning.keys()]){if(engine.particleOwners.get(p)!==s||seen.has(p))return false;seen.add(p);}return seen.size===engine.particleOwners.size;};
const timings=[];

async function checkReplacementPatterns(doc,engine,manager,update,settled){
    const {DotMatrixEngine}=await module('engine/DotMatrixEngine.js');
    const {createRectangleTargets}=await module('engine/DotMatrixPerimeter.js');
    for(const pattern of ['sequential','distributed','simultaneous']){
        settled.configureSettledRecruitment({...settled.settledRecruitmentDefaults,pattern,intervalSeconds:0.25,
            targetsPerPass:4,replacementsPerPass:4,maxConcurrentReplacements:16});
        const lab=new DotMatrixEngine(doc.createElement('canvas'));lab.width=800;lab.height=400;lab.generateGrid();
        const targets=createRectangleTargets(110,110,3,2,20);
        lab.formShape('test',targets);lab.setShapeRecruitment('test','settled');
        const shape=lab.shapes.get('test'),state=shape.recruitment,prepared=shape.settledRecruitment.prepared;
        const original=shape.members.slice();
        const move=dx=>{
            lab.setShapeRecruitmentInteraction('test',true);
            lab.translateShape('test',dx,0);
            lab.update(0.01);
            lab.setShapeRecruitmentInteraction('test',false);
        };
        move(300);
        state.elapsed=0;
        lab.update(0.01);
        const first=[...(pattern==='simultaneous'?prepared:state.incoming).values()].map(h=>h.index);
        check(String(first)===(pattern==='sequential'?'0,1,2,3':'0,8,4,2'),
            `${pattern} scans in the first tick despite the previous interval and follows its expected order`);
        if(pattern==='simultaneous'){
            check(state.incoming.size===0&&[...prepared.keys()].every(p=>p.targetX===p.homeX&&p.targetY===p.homeY)&&exclusive(lab),
                'preparation reserves candidates exclusively without starting their springs');
            shape.recruitmentPaused=true;
            lab.update(0.25);
            check(prepared.size===4&&state.remaining===6,'paused preparation preserves candidates and scan position');
            shape.recruitmentPaused=false;
            move(-20);
            check(prepared.size===0&&exclusive(lab),'drag clears prepared reservations immediately');
            lab.update(0.01);lab.update(0.25);
            check(prepared.size===8&&state.incoming.size===0,'preparation spans multiple bounded scans');
            lab.update(0.25);
            check(prepared.size===0&&state.incoming.size===targets.length&&original.every((p,i)=>shape.members[i]===p),
                'a full batch starts together while all original slots remain covered');
            move(20);lab.update(0.01);
            check(state.incoming.size===0&&prepared.size===4&&exclusive(lab),'release can prepare again after safely unwinding active handoffs');
            const reservations=[...prepared.keys()];
            lab.releaseShape('test');
            check(reservations.every(p=>!lab.particleOwners.has(p))&&exclusive(lab),'close releases staged reservations');
        }

        const entries=manager.stack;
        const shapes=entries.map(e=>engine.shapes.get(e.preview.panel.id));
        const scenarios=[{label:'small',width:150,height:90,count:1},
            {label:'large',width:720,height:480,count:1},{label:'overlap',width:720,height:440,count:2}];
        doc.querySelector(`[data-settled-preset="${pattern==='simultaneous'?'simultaneous':'fast'}"]`).click();
        settled.configureSettledRecruitment({pattern});
        for(const {label,width,height,count} of scenarios){
            const active=shapes.slice(0,count);
            for(const [i,s] of shapes.entries()){
                engine.setShapeRecruitmentInteraction(s.id,true);
                entries[i].preview.moveTo(20+i*10,20+i*10);
                entries[i].preview.resizeTo(width,height);
            }
            for(let i=0;i<60;i++)update(0.01);
            const borders=active.map(s=>s.members.slice());
            for(const [i,s] of active.entries())entries[i].preview.moveTo(580+i*10,335+i*10);
            update(0.01);
            check(active.every((s,i)=>s.members.every((p,j)=>p===borders[i][j])&&!s.recruitment.incoming.size),
                `${pattern} ${label}: dragging retains membership after resize`);
            const samples=[],scanSamples=[];
            let bounded=true,starts=0,peakBatch=0;
            for(const s of active)engine.setShapeRecruitmentInteraction(s.id,false);
            for(let frame=0;frame<4000;frame++){
                const before=active.map(s=>({incoming:new Set(s.recruitment.incoming.keys()),remaining:s.recruitment.remaining,
                    prepared:s.settledRecruitment.prepared.size}));
                const start=performance.now();
                update(0.01);
                const elapsed=performance.now()-start;
                samples.push(elapsed);
                let scanned=active.some((s,i)=>s.recruitment.remaining!==before[i].remaining||s.settledRecruitment.prepared.size!==before[i].prepared);
                for(const [i,s] of active.entries()){
                    const added=[...s.recruitment.incoming.keys()].filter(p=>!before[i].incoming.has(p)).length;
                    scanned||=added>0;
                    starts+=added;peakBatch=Math.max(peakBatch,added);
                    bounded&&=added<=(pattern==='simultaneous'?64:32)&&s.recruitment.incoming.size+s.settledRecruitment.prepared.size<=64;
                }
                if(scanned)scanSamples.push(elapsed);
                if(active.every(s=>s.settledRecruitment.converged))break;
            }
            check(bounded&&starts>0&&active.every(s=>s.settledRecruitment.converged)&&exclusive(engine),
                `${pattern} ${label}: bounded, exclusive handoffs converge while stationary`);
            if(pattern==='simultaneous'){
                check(peakBatch>0&&(label==='small'||peakBatch>32),`${label}: actual synchronized batches launch`);
                const stats=values=>{
                    values.sort((a,b)=>a-b);
                    return [values.length,...[values[Math.floor(values.length/2)],values[Math.floor(values.length*0.95)],values.at(-1)].map(ms=>ms.toFixed(2))];
                };
                timings.push(`${label}, slots ${active.map(s=>s.members.length).join('+')}, largest batch ${peakBatch}, all ticks [n, median, p95, max] ${stats(samples)}, scan/launch ticks ${stats(scanSamples)}`);
            }
        }
        const free=engine.particles.filter(p=>!engine.particleOwners.has(p));
        engine.formShape('pattern-scarcity',free.map(p=>({x:p.homeX,y:p.homeY})),{candidates:free});
        const [s]=shapes;
        engine.setShapeRecruitmentInteraction(s.id,true);entries[0].preview.moveTo(260,145);
        engine.setShapeRecruitmentInteraction(s.id,false);update(0.01);
        check(s.settledRecruitment.converged&&s.recruitment.incoming.size===0&&exclusive(engine),
            `${pattern} parks on exhaustion without stealing another shape's particles`);
        engine.releaseShape('pattern-scarcity');
        let retried=false;
        for(let i=0;i<300;i++){
            update(0.01);
            if(!s.settledRecruitment.converged){retried=true;break;}
        }
        check(retried&&exclusive(engine),`${pattern} wakes on particle availability`);
    }
}
try{
    const doc=await load('../playground.html'),lab=await module('playground/main.js'),settled=await module('engine/SettledParticleRecruitment.js');
    const {engine,windowManager:manager}=lab,mode=doc.getElementById('window-particle-mode'),delay=doc.getElementById('dynamic-settleDelay');
    check(mode.value==='settled'&&mode.options.length===4,'Settled starts selected alongside all three unchanged modes');
    const pattern=doc.getElementById('settled-pattern'),presetButton=name=>doc.querySelector(`[data-settled-preset="${name}"]`);
    check(delay.value==='0'&&delay.min==='0'&&delay.max==='1000'&&delay.step==='5'&&pattern.value==='sequential','zero-delay Sequential default and 5ms increments');
    delay.value='305';delay.dispatchEvent(new frame.contentWindow.Event('input'));
    pattern.value='distributed';pattern.dispatchEvent(new frame.contentWindow.Event('change'));
    check(settled.settledRecruitmentSettings.settleDelay===0.305&&delay.parentElement.querySelector('output').value==='305 ms'&&settled.settledRecruitmentSettings.pattern==='distributed','delay and pattern edits apply live, with engineering units converted');
    let copied;Object.defineProperty(frame.contentWindow.navigator,'clipboard',{configurable:true,value:{writeText:async value=>{copied=value;}}});doc.getElementById('dynamic-copy').click();await tick();
    const preset=JSON.parse(copied);check(preset.schema===1&&preset.mode==='settled'&&preset.settled.settleDelay===0.305&&preset.settled.pattern==='distributed'&&
        preset.settings.searchRadius===42&&preset.settings.intervalSeconds===0.015&&preset.settings.fadeInSeconds===0.05,
        'Copy Preset includes the current Settled tuning and delay in seconds');
    for(const name of ['fast','simultaneous','original']){
        presetButton(name).click();const settings=settled.settledRecruitmentSettings;
        const expected=name==='original'?[0.045,64,10,32,0.075]:name==='fast'?[0.015,128,32,64,0.05]:[0.045,128,32,64,0.075];
        check(delay.value==='0'&&pattern.value===(name==='simultaneous'?name:'sequential')&&
            [settings.intervalSeconds,settings.targetsPerPass,settings.replacementsPerPass,settings.maxConcurrentReplacements,settings.fadeInSeconds].every((value,i)=>value===expected[i]),
            `Quick preset applies ${name} and synchronizes the controls`);
    }
    presetButton('simultaneous').click();doc.getElementById('dynamic-reset').click();
    const approved=JSON.stringify(settled.settledRecruitmentDefaults);
    check(delay.value==='0'&&pattern.value==='sequential'&&JSON.stringify(settled.settledRecruitmentSettings)===approved&&mode.value==='settled',
        'Reset restores the approved Settled preset with mode retained');
    const dynamic=await module('engine/DynamicParticleRecruitment.js');
    check(JSON.stringify(dynamic.recruitmentSettings)===JSON.stringify(dynamic.dynamicRecruitmentDefaults),'Settled quick presets and reset leave Dynamic defaults intact');
    mode.value='dynamic';mode.dispatchEvent(new frame.contentWindow.Event('change'));
    check(doc.getElementById('settled-recruitment-controls').hidden,'pattern and quick presets are Settled-only');
    const scanInterval=doc.getElementById('dynamic-intervalSeconds');
    scanInterval.value='80';scanInterval.dispatchEvent(new frame.contentWindow.Event('input'));
    check(dynamic.recruitmentSettings.intervalSeconds===0.08&&JSON.stringify(settled.settledRecruitmentSettings)===approved,'Dynamic edits leave Settled tuning intact');
    doc.getElementById('dynamic-reset').click();
    mode.value='settled';mode.dispatchEvent(new frame.contentWindow.Event('change'));
    check(scanInterval.value==='15'&&doc.getElementById('dynamic-fadeInSeconds').value==='50','returning to Settled displays its own approved tuning');
    let rejected=0;for(const settleDelay of [-0.1,1.1,Infinity,NaN])try{settled.configureSettledRecruitment({settleDelay});}catch{rejected++;}
    try{settled.configureSettledRecruitment({settleDelay:0.8,pattern:'unknown'});}catch{rejected++;}
    check(rejected===5&&settled.settledRecruitmentSettings.settleDelay===0,'invalid delay or pattern patches are rejected atomically');
    settled.configureSettledRecruitment({settleDelay:0.15});
    doc.getElementById('window-a-open').click();doc.getElementById('window-b-open').click();await wait(()=>manager.stack.every(e=>e.preview.opacity===1),'windows reveal');
    const [a,b]=manager.stack,shape=engine.shapes.get(a.preview.panel.id),pool=engine.particles,ids=pool.slice(),update=engine.update.bind(engine);engine.update=()=>{};
    const step=(n,dt=0.01)=>{for(let i=0;i<n;i++)update(dt);};
    const interaction=active=>engine.setShapeRecruitmentInteraction(shape.id,active);
    const stable=members=>members.length===shape.members.length&&members.every((p,i)=>p===shape.members[i]);
    const converge=()=>{for(let i=0;i<6000;i++){update(0.01);if(shape.settledRecruitment.converged&&!shape.recruitment.incoming.size&&!shape.returning.size)return i;}throw Error('stationary convergence timeout');};
    try{
        interaction(true);const members=shape.members.slice(),snapshot=pool.map(p=>[p.x,p.y,p.velocityX,p.velocityY]);
        interaction(true);check(pool.every((p,i)=>p.x===snapshot[i][0]&&p.y===snapshot[i][1]&&p.velocityX===snapshot[i][2]&&p.velocityY===snapshot[i][3]),'interaction start does not reset positions or velocities');
        for(let i=0;i<25;i++){a.preview.moveTo(60+(i%4)*100,70+(i%3)*80);step(5);check(stable(members)&&!shape.recruitment.incoming.size,'drag keeps exact Persistent border membership '+i);}
        interaction(false);step(14);check(!shape.recruitment.incoming.size&&stable(members),'no handoff begins before settle delay');
        step(2);check(shape.recruitment.incoming.size>0,'release starts bounded recruitment at final position after delay');
        let bounded=true;for(let i=0;i<100;i++){const before=new Set(shape.recruitment.incoming.keys());update(0.01);const added=[...shape.recruitment.incoming.keys()].filter(p=>!before.has(p)).length;bounded&&=added<=settled.settledRecruitmentSettings.replacementsPerPass&&shape.recruitment.incoming.size<=settled.settledRecruitmentSettings.maxConcurrentReplacements;}
        check(bounded&&exclusive(engine),'stationary handoffs remain bounded and exclusively owned');converge();
        check(!stable(members),'stationary recruitment improves membership without further window movement');
        const parked=JSON.stringify([shape.recruitment.cursor,shape.recruitment.remaining,shape.recruitment.elapsed,shape.members.map(p=>pool.indexOf(p))]);step(300);
        check(parked===JSON.stringify([shape.recruitment.cursor,shape.recruitment.remaining,shape.recruitment.elapsed,shape.members.map(p=>pool.indexOf(p))]),'converged stationary window parks instead of scanning indefinitely');
        settled.configureSettledRecruitment({fadeInSeconds:0.4,joinDistance:64,targetsPerPass:1,replacementsPerPass:1});
        interaction(true);a.preview.moveTo(600,430);interaction(false);
        for(let i=0;i<1500&&!([...shape.recruitment.incoming.values()].some(h=>h.glow>0&&h.glow<1));i++)update(0.01);
        const handoff=[...shape.recruitment.incoming.values()].find(h=>h.glow>0&&h.glow<1);check(Boolean(handoff),'interruption fixture catches a partially lit handoff');
        const beforeInterrupt=shape.members.slice(),glow=handoff.glow;interaction(true);
        check(handoff.glow===glow&&stable(beforeInterrupt),'new drag leaves partially lit handoff continuous at interaction boundary');
        step(1);check(handoff.glow<glow&&stable(beforeInterrupt),'interrupted handoff smoothly fades newcomer while original border remains');
        for(let i=0;i<60;i++){a.preview.moveTo(150+(i%4)*80,160+(i%3)*50);update(0.01);}
        check(stable(beforeInterrupt)&&!shape.recruitment.incoming.size&&exclusive(engine),'repeated dragging safely unwinds in-flight handoffs without swapping border members');
        interaction(false);step(5);interaction(true);step(50);interaction(false);step(14);
        check(!shape.recruitment.incoming.size,'latest interaction restarts full release delay');
        settled.configureSettledRecruitment(settled.settledRecruitmentDefaults);converge();
        interaction(true);const slots=new Map([...shape.slots].map(([slot,i])=>[slot,shape.members[i]]));a.preview.resizeTo(620,360);step(25);
        check([...shape.slots].every(([slot,i])=>!slots.has(slot)||slots.get(slot)===shape.members[i])&&!shape.recruitment.incoming.size,'resize retains surviving structural slots and suspends optional recruitment');
        a.preview.resizeTo(340,200);step(25);check(exclusive(engine),'resize structural removals preserve exclusive ownership');interaction(false);converge();
        for(let i=0;i<5;i++){interaction(true);a.preview.moveTo(180+i*15,160+i*12);b.preview.moveTo(190+i*15,170+i*12);step(5);interaction(false);converge();check(exclusive(engine),'overlapping repeated drag/recovery stays exclusive '+i);}
        settled.configureSettledRecruitment({movementThreshold:0,minimumImprovement:0});converge();step(200);
        check(shape.settledRecruitment.converged,'zero movement/improvement settings converge without equal-distance swap loops');
        settled.configureSettledRecruitment(settled.settledRecruitmentDefaults);
        const free=pool.filter(p=>!engine.particleOwners.has(p));engine.formShape('scarcity',free.map(p=>({x:p.homeX,y:p.homeY})),{candidates:free});
        interaction(true);a.preview.moveTo(500,350);interaction(false);step(200);const cursor=shape.recruitment.cursor;step(200);
        check(shape.settledRecruitment.converged&&shape.recruitment.cursor===cursor&&exclusive(engine),'scarce-particle pass parks safely without stealing or repeated scans');
        engine.releaseShape('scarcity');converge();check(exclusive(engine),'availability change resumes stationary recovery without movement');
        for(const value of ['persistent','dynamic','real-time','settled']){manager.setRecruitment(value);step(40);check(exclusive(engine)&&a.preview.recruitmentMode===value,'mode switching remains safe: '+value);}
        interaction(true);manager.setRecruitment('dynamic');manager.setRecruitment('settled');
        // Emulate the same active gesture flag used by ParticleWindow.setRecruitment.
        a.preview.gesture={};a.preview.setRecruitment('settled');check(shape.settledRecruitment.interacting,'switching into Settled during a gesture keeps recruitment suspended');a.preview.gesture=null;interaction(false);
        check(engine.particles===pool&&pool.every((p,i)=>p===ids[i]),'all movement, recovery, resizing and mode changes retain the persistent pool');
        await checkReplacementPatterns(doc,engine,manager,update,settled);
    }finally{
        engine.update=update;
        settled.configureSettledRecruitment(settled.settledRecruitmentDefaults);
    }
    const prod=await load('../index.html?boot=off'),{boot}=await module('main.js'),wm=boot.connections.manager;
    const entry=wm.stack.find(e=>e.preview.panel.id==='app-projects');
    check(wm.stack.every(e=>e.preview.recruitmentMode==='settled'),'production launchers all start with Settled recruitment');
    const prodSettled=await module('engine/SettledParticleRecruitment.js');
    check(JSON.stringify(prodSettled.settledRecruitmentSettings)===approved,'production and playground use the same approved default values');
    entry.launcher.click();await wait(()=>entry.preview.opacity===1,'production reveal');
    const s=boot.engine.shapes.get(entry.preview.panel.id);entry.preview.moveTo(entry.preview.geometry.x+80,entry.preview.geometry.y+30);
    entry.preview.panel.querySelector('[data-window-action="maximize"]').click();await wait(()=>entry.preview.panel.dataset.fullscreen==='full','fullscreen');
    const paused=JSON.stringify([s.settledRecruitment,s.recruitment.cursor,s.recruitment.remaining,[...s.recruitment.incoming.values()].map(h=>h.glow)]);for(let i=0;i<12;i++)await tick();
    check(s.recruitmentPaused&&paused===JSON.stringify([s.settledRecruitment,s.recruitment.cursor,s.recruitment.remaining,[...s.recruitment.incoming.values()].map(h=>h.glow)]),'fullscreen suspends settle clock, scanning and handoffs');
    entry.preview.panel.querySelector('[data-window-action="maximize"]').click();await wait(()=>!entry.preview.panel.dataset.fullscreen,'restore');check(!s.recruitmentPaused,'fullscreen restore resumes Settled state');
    entry.launcher.click();check(entry.minimized&&!s.recruitment&&!s.settledRecruitment,'minimize releases handoffs and settle state');entry.launcher.click();await wait(()=>entry.preview.opacity===1,'minimized restore');
    check(entry.preview.isOpen&&boot.engine.shapes.get(entry.preview.panel.id).settledRecruitment,'restore safely initializes Settled recovery again');
    entry.preview.panel.querySelector('[data-window-action="close"]').click();check(!entry.preview.isOpen&&!boot.engine.shapes.get(entry.preview.panel.id)?.settledRecruitment&&exclusive(boot.engine),'close releases Settled state with exclusive returning ownership');
    document.getElementById('result').textContent=`PASS (${checks.length})\n${checks.join('\n')}\nSimultaneous update timing (ms)\n${timings.join('\n')}`;
}catch(error){document.getElementById('result').textContent=`FAIL: ${error.stack}\nPassed: ${checks.join('\n')}`;}
