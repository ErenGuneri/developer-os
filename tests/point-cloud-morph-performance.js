import { AnimatedSurfaceCloud } from "../js/local/AnimatedSurfaceCloud.js";
import { acquireAnimatedAsset, clearAnimatedAssetCache, creaturePresets } from "../js/local/AnimatedGLBAssets.js";
import { PointCloudMorph, orbit3DDefaults } from "../js/local/PointCloudMorph.js";
import { pointCloudSettings } from "../js/local/PointCloudCanvas.js";
import { ThreePointCloudRenderer } from "../js/local/ThreePointCloudRenderer.js";
import { framePercentiles } from "../js/local/PointCloudFrameStats.js";

const next=()=>new Promise(r=>requestAnimationFrame(r));
const stats=s=>Object.fromEntries(Object.entries(framePercentiles(s)).map(([k,v])=>[k,Number(v.toFixed(3))]));
export async function runMorphBenchmark({counts=[1000,3000,8000],warmup=16,frames=48}={}){
    const canvas=document.createElement("canvas"),gpu=new ThreePointCloudRenderer(canvas),rows=[],dpr=Math.min(devicePixelRatio,2),rotation={x:0.08,y:-0.65,z:0};
    document.getElementById("stage").replaceChildren(canvas);
    const gl=gpu.renderer.getContext(),debug=gl.getExtension("WEBGL_debug_renderer_info"),device=gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
    let interrupted=document.hidden;const hidden=()=>{interrupted||=document.hidden;};document.addEventListener("visibilitychange",hidden);
    async function prepare(key,count){const preset=creaturePresets[key],s=new AnimatedSurfaceCloud(await acquireAnimatedAsset(preset.url),{clip:preset.clip});s.setAppearance(preset.material);s.seek(0.5,count);return s;}
    try{
        for(const count of counts)for(const [from,to] of [["lumiraptor","skywhale"],["skywhale","lumiraptor"]]){
            const initial=await prepare(from,count),fromSettings={...pointCloudSettings,...creaturePresets[from].appearance,count},toSettings={...pointCloudSettings,...creaturePresets[to].appearance,count};
            const morph=new PointCloudMorph(initial,fromSettings);
            try{
                const idle=[],idleDraw=[],idleSync=[];
                for(let i=0;i<warmup+frames;i++){
                    if(interrupted)throw Error("Page hidden; rerun in foreground.");await next();morph.update(1/60,fromSettings);
                    const start=performance.now();gpu.draw(morph.model,rotation,fromSettings,480,320,dpr);
                    if(i>=warmup){idle.push(initial.deformationMs);idleDraw.push(performance.now()-start);idleSync.push(morph.updateMs);}
                }
                const destination=await prepare(to,count);morph.begin(destination,toSettings,orbit3DDefaults,rotation);
                const matching=morph.matchingMs,update=[],staging=[],submission=[],cadence=[];
                let time=await next();
                const dt=morph.transition.duration/(frames+warmup);
                for(let i=0;i<warmup+frames;i++){
                    if(interrupted)throw Error("Page hidden; rerun in foreground.");morph.update(dt,toSettings);
                    const start=performance.now();gpu.draw(morph.model,rotation,toSettings,480,320,dpr);const end=performance.now(),stamp=await next();
                    if(i>=warmup){update.push(morph.updateMs);staging.push(gpu.bufferUpdateMs);submission.push(end-start);cadence.push(stamp-time);}time=stamp;
                }
                rows.push({from,to,count,matchingMs:Number(matching.toFixed(3)),deformationMs:stats(idle),idlePresentationMs:stats(idleSync),idleRenderMs:stats(idleDraw),
                    morphMs:stats(update),bufferStagingMs:stats(staging),renderSubmissionMs:stats(submission),rafMs:stats(cadence)});
                document.getElementById("result").textContent=JSON.stringify(rows,null,2);
            }finally{morph.dispose();}
        }
        return{rows,conditions:{device,browser:navigator.userAgent,width:480,height:320,dpr,warmup,frames,sorted:true,glow:"creature-specific body and organ presets",
            destination:"held pose during morph, eased playback at handoff",timing:"CPU submission/staging only; GPU execution not fenced",choreography:orbit3DDefaults}};
    }finally{document.removeEventListener("visibilitychange",hidden);gpu.dispose();clearAnimatedAssetCache();document.getElementById("stage").replaceChildren();}
}
document.getElementById("run").addEventListener("click",async e=>{e.target.disabled=true;try{window.morphBenchmark=await runMorphBenchmark();document.getElementById("result").textContent=JSON.stringify(window.morphBenchmark,null,2);}catch(error){document.getElementById("result").textContent=error.message;}finally{e.target.disabled=false;}});
