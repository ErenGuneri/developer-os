const frame=document.querySelector('iframe'),checks=[];
const check=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
const tick=()=>new Promise(r=>requestAnimationFrame(r));
const wait=async(fn,label)=>{const end=performance.now()+15000;while(performance.now()<end){if(fn())return;await tick();}throw Error(label);};
async function load(url){await new Promise(r=>{frame.onload=r;frame.src=url;});return frame.contentDocument;}
const module=name=>frame.contentWindow.eval(`import(${JSON.stringify(new URL('../js/'+name,import.meta.url).href)})`);
const exclusive=engine=>{const seen=new Map();for(const s of engine.shapes.values())for(const p of [...(s.active?s.members:[]),...(s.recruitment?.incoming.keys()??[]),...s.returning.keys()]){if(engine.particleOwners.get(p)!==s||seen.has(p)&&seen.get(p)!==s)return false;seen.set(p,s);}return true;};
try{
    const doc=await load('../playground.html'),lab=await module('playground/main.js'),dynamic=await module('engine/DynamicParticleRecruitment.js'),settled=await module('engine/SettledParticleRecruitment.js');
    const {engine,windowManager:manager}=lab,mode=doc.getElementById('window-particle-mode'),delay=doc.getElementById('dynamic-settleDelay');
    check(mode.value==='settled'&&mode.options.length===4,'Settled starts selected alongside all three unchanged modes');
    check(delay.value==='0.15'&&delay.min==='0'&&delay.max==='1'&&settled.settledRecruitmentSettings.settleDelay===0.15,'Settle Delay initializes to 0.15 seconds with 0–1 limits');
    delay.value='0.3';delay.dispatchEvent(new frame.contentWindow.Event('input'));
    check(settled.settledRecruitmentSettings.settleDelay===0.3&&delay.parentElement.querySelector('output').value==='0.3 s','delay edits apply live with a displayed seconds value');
    let copied;Object.defineProperty(frame.contentWindow.navigator,'clipboard',{configurable:true,value:{writeText:async value=>{copied=value;}}});doc.getElementById('dynamic-copy').click();await tick();
    const preset=JSON.parse(copied);check(preset.mode==='settled'&&preset.settled.settleDelay===0.3&&preset.settings.searchRadius===42,'Copy Preset includes selected Settled mode, delay and shared Dynamic settings');
    doc.getElementById('dynamic-reset').click();check(delay.value==='0.15'&&settled.settledRecruitmentSettings.settleDelay===0.15,'Reset restores delay and shared defaults without changing selected mode');
    let rejected=0;for(const settleDelay of [-0.1,1.1,Infinity,NaN])try{settled.configureSettledRecruitment({settleDelay});}catch{rejected++;}
    check(rejected===4&&settled.settledRecruitmentSettings.settleDelay===0.15,'invalid settle delays cannot create unbounded or negative timing');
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
        let bounded=true;for(let i=0;i<100;i++){const before=new Set(shape.recruitment.incoming.keys());update(0.01);const added=[...shape.recruitment.incoming.keys()].filter(p=>!before.has(p)).length;bounded&&=added<=dynamic.recruitmentSettings.replacementsPerPass&&shape.recruitment.incoming.size<=dynamic.recruitmentSettings.maxConcurrentReplacements;}
        check(bounded&&exclusive(engine),'stationary handoffs remain bounded and exclusively owned');converge();
        check(!stable(members),'stationary recruitment improves membership without further window movement');
        const parked=JSON.stringify([shape.recruitment.cursor,shape.recruitment.remaining,shape.recruitment.elapsed,shape.members.map(p=>pool.indexOf(p))]);step(300);
        check(parked===JSON.stringify([shape.recruitment.cursor,shape.recruitment.remaining,shape.recruitment.elapsed,shape.members.map(p=>pool.indexOf(p))]),'converged stationary window parks instead of scanning indefinitely');
        dynamic.configureDynamicRecruitment({fadeInSeconds:0.4,joinDistance:64,targetsPerPass:1,replacementsPerPass:1});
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
        dynamic.configureDynamicRecruitment(dynamic.dynamicRecruitmentDefaults);converge();
        interaction(true);const slots=new Map([...shape.slots].map(([slot,i])=>[slot,shape.members[i]]));a.preview.resizeTo(620,360);step(25);
        check([...shape.slots].every(([slot,i])=>!slots.has(slot)||slots.get(slot)===shape.members[i])&&!shape.recruitment.incoming.size,'resize retains surviving structural slots and suspends optional recruitment');
        a.preview.resizeTo(340,200);step(25);check(exclusive(engine),'resize structural removals preserve exclusive ownership');interaction(false);converge();
        for(let i=0;i<5;i++){interaction(true);a.preview.moveTo(180+i*15,160+i*12);b.preview.moveTo(190+i*15,170+i*12);step(5);interaction(false);converge();check(exclusive(engine),'overlapping repeated drag/recovery stays exclusive '+i);}
        dynamic.configureDynamicRecruitment({movementThreshold:0,minimumImprovement:0});converge();step(200);
        check(shape.settledRecruitment.converged,'zero movement/improvement settings converge without equal-distance swap loops');
        dynamic.configureDynamicRecruitment(dynamic.dynamicRecruitmentDefaults);
        const free=pool.filter(p=>!engine.particleOwners.has(p));engine.formShape('scarcity',free.map(p=>({x:p.homeX,y:p.homeY})),{candidates:free});
        interaction(true);a.preview.moveTo(500,350);interaction(false);step(200);const cursor=shape.recruitment.cursor;step(200);
        check(shape.settledRecruitment.converged&&shape.recruitment.cursor===cursor&&exclusive(engine),'scarce-particle pass parks safely without stealing or repeated scans');
        engine.releaseShape('scarcity');converge();check(exclusive(engine),'availability change resumes stationary recovery without movement');
        for(const value of ['persistent','dynamic','real-time','settled']){manager.setRecruitment(value);step(40);check(exclusive(engine)&&a.preview.recruitmentMode===value,'mode switching remains safe: '+value);}
        interaction(true);manager.setRecruitment('dynamic');manager.setRecruitment('settled');
        // Emulate the same active gesture flag used by ParticleWindow.setRecruitment.
        a.preview.gesture={};a.preview.setRecruitment('settled');check(shape.settledRecruitment.interacting,'switching into Settled during a gesture keeps recruitment suspended');a.preview.gesture=null;interaction(false);
        check(engine.particles===pool&&pool.every((p,i)=>p===ids[i]),'all movement, recovery, resizing and mode changes retain the persistent pool');
    }finally{engine.update=update;dynamic.configureDynamicRecruitment(dynamic.dynamicRecruitmentDefaults);}
    const prod=await load('../index.html?boot=off'),{boot}=await module('main.js'),wm=boot.connections.manager;
    const entry=wm.stack.find(e=>e.preview.panel.id==='app-projects');check(entry.preview.recruitmentMode==='persistent','production recruitment default remains Persistent');
    wm.setRecruitment('settled');entry.launcher.click();await wait(()=>entry.preview.opacity===1,'production reveal');
    const s=boot.engine.shapes.get(entry.preview.panel.id);entry.preview.moveTo(entry.preview.geometry.x+80,entry.preview.geometry.y+30);
    entry.preview.panel.querySelector('[data-window-action="maximize"]').click();await wait(()=>entry.preview.panel.dataset.fullscreen==='full','fullscreen');
    const paused=JSON.stringify([s.settledRecruitment,s.recruitment.cursor,s.recruitment.remaining,[...s.recruitment.incoming.values()].map(h=>h.glow)]);for(let i=0;i<12;i++)await tick();
    check(s.recruitmentPaused&&paused===JSON.stringify([s.settledRecruitment,s.recruitment.cursor,s.recruitment.remaining,[...s.recruitment.incoming.values()].map(h=>h.glow)]),'fullscreen suspends settle clock, scanning and handoffs');
    entry.preview.panel.querySelector('[data-window-action="maximize"]').click();await wait(()=>!entry.preview.panel.dataset.fullscreen,'restore');check(!s.recruitmentPaused,'fullscreen restore resumes Settled state');
    entry.launcher.click();check(entry.minimized&&!s.recruitment&&!s.settledRecruitment,'minimize releases handoffs and settle state');entry.launcher.click();await wait(()=>entry.preview.opacity===1,'minimized restore');
    check(entry.preview.isOpen&&boot.engine.shapes.get(entry.preview.panel.id).settledRecruitment,'restore safely initializes Settled recovery again');
    entry.preview.panel.querySelector('[data-window-action="close"]').click();check(!entry.preview.isOpen&&!boot.engine.shapes.get(entry.preview.panel.id)?.settledRecruitment&&exclusive(boot.engine),'close releases Settled state with exclusive returning ownership');
    document.getElementById('result').textContent=`PASS (${checks.length})\n${checks.join('\n')}`;
}catch(error){document.getElementById('result').textContent=`FAIL: ${error.stack}\nPassed: ${checks.join('\n')}`;}
