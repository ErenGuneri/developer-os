import { creaturePresets } from "./animatedModelPresets.js";
import { orbit3DDefaults } from "./PointCloudMorph.js";
import { AnimatedModelCycle } from "./AnimatedModelCycle.js";
import { autoReturnDefaults } from "./CreatureOrientationRecovery.js";

const appearanceKeys = ["count", "distance", "fov", "zoom", "radius", "baseColor", "accentColor", "brightness", "opacity", "glowIntensity", "glowRadius", "lighting", "frontOnly", "depthShading", "depthSort", "sizeByDepth"];
export function animatedModelControls(view, { seed, beforeLoad, onLoad, sync, signal }) {
    const get = id => document.getElementById(`animated-${id}`), host = get("models"), controls = get("controls"), status = get("status");
    const presets = new Map(); let key = null, currentSource = null, request = 0, fallbackMessage = null, previousMotion;
    const choreography={...orbit3DDefaults};
    const recovery={...autoReturnDefaults};
    function syncDefaults() {
        for(const [field,value] of Object.entries(choreography)) {
            get(`morph-${field}`).value=value;
            const output=get(`morph-${field}-value`);if(output)output.textContent=value;
        }
        get("return-enabled").checked=recovery.enabled;
        get("return-delay").value=recovery.idleDelay;
        get("return-duration").value=recovery.duration;
    }
    syncDefaults();
    view.cycle=new AnimatedModelCycle(next=>load(creaturePresets[next].url,next,creaturePresets[next],{morph:true,automatic:true}),()=>view.loadController?.abort());
    view.cycle.onReport=refresh;
    const pauseAuto=()=>view.cycle.configure({paused:true});
    const listen = (id, event, fn) => get(id).addEventListener(event, e=>{if(!id.startsWith("cycle"))pauseAuto();fn(e);}, { signal });
    function save() {
        const a = view.animated;
        if (!key || !a) return;
        presets.set(key, { appearance: Object.fromEntries(appearanceKeys.map(k => [k, view.settings[k]])),
            orientation: [view.orientation.x, view.orientation.y, view.orientation.z], clip: a.clipName, time: a.time,
            playback: { playing: a.playing, loop: a.loop, speed: a.speed, frequency: a.frequency, lockRoot: a.lockRoot },
            accents: { materialAccent: a.materialAccent, accentBrightness: a.accentBrightness, accentGlow: a.accentGlow } });
    }
    function refresh() {
        const a = view.animated;
        const cycle=view.cycle, presentation=view.presentation;
        get("cycle-enabled").checked=cycle.enabled;
        get("cycle-enabled").disabled=!a||!key||view.motion.matches;
        get("cycle-pause").disabled=!cycle.enabled;
        get("cycle-pause").textContent=cycle.paused?"Resume cycle":"Pause cycle";
        get("morph-progress").value=presentation?.progress??1;
        get("morph-progress-value").textContent=presentation?.transition?`${Math.round(presentation.progress*100)}%` : cycle.enabled?(cycle.paused?"Cycle paused":`${cycle.elapsed.toFixed(1)} / ${cycle.hold[key]??8} s`):"Ready";
        get("morph-matching").textContent=`${(presentation?.matchingMs??0).toFixed(2)} ms`;
        get("morph-update").textContent=`${(presentation?.updateMs??0).toFixed(2)} ms`;
        controls.disabled = !a;
        get("return-controls").disabled=!view.orientationRecovery;
        if (!a) return;
        get("play").textContent = a.playing ? "Pause" : "Play";
        get("play").setAttribute("aria-pressed", String(a.playing));
        get("time").max = a.duration;
        if (document.activeElement !== get("time")) get("time").value = a.time;
        get("time-value").textContent = `${a.time.toFixed(2)} / ${a.duration.toFixed(2)} s`;
        get("diagnostic-time").textContent = `${a.clipName} · ${a.time.toFixed(2)} s${view.motion.matches ? " · reduced motion" : ""}`;
        get("deformation").textContent = `${a.deformationMs.toFixed(2)} ms`;
        get("buffer").textContent = view.gpu ? `${(view.gpu.bufferUpdateMs ?? 0).toFixed(2)} ms` : "—";
        get("render").textContent = `${(view.renderMs ?? 0).toFixed(2)} ms`;
        if (view.meshInspection && !view.gpu && (view.backendError || view.settings.rendererMode === "canvas")) {
            fallbackMessage ??= status.textContent;
            status.textContent = "Original mesh inspection requires WebGL 2; showing the point cloud fallback.";
        } else if (fallbackMessage !== null) { status.textContent = fallbackMessage; fallbackMessage = null; }
    }
    function syncPlayback() {
        const a = view.animated; if (!a) return;
        for (const [id, value] of Object.entries({ speed: a.speed, frequency: a.frequency, presentation: view.meshInspection ? "mesh" : "points" })) get(id).value = value;
        for (const [id, value] of Object.entries({ loop: a.loop, root: a.lockRoot, accent: a.materialAccent })) get(id).checked = value;
        get("brightness").value = a.accentBrightness; get("glow").value = a.accentGlow;
        for (const [id, value] of [["speed", a.speed], ["brightness", a.accentBrightness], ["glow", a.accentGlow]]) get(`${id}-value`).textContent = `${value}×`;
        get("clip").replaceChildren(...a.clips.map(c => new Option(c.name, c.name, false, c.name === a.clipName)));
        refresh();
    }
    async function load(source, nextKey, preset,{morph=false,automatic=false}={}) {
        if(!automatic)pauseAuto();
        if(!view.animated)previousMotion={motionMode:view.settings.motionMode,speed:view.settings.speed};
        save(); const revision = ++request; fallbackMessage = null; beforeLoad(); status.textContent = "Loading animated surface…";
        try {
            const saved = presets.get(nextKey);
            const useMorph=morph&&Boolean(view.animated), appearance={...(saved?.appearance??preset?.appearance)};
            if(useMorph)for(const field of ["distance","fov","zoom","projection","motionMode","speed"])delete appearance[field];
            const loaded=await view.loadGLB(source, { seed: seed(), clip: saved?.clip ?? preset?.clip, time:saved?.time,
                playback:saved?.playback, material:saved?.accents??preset?.material, appearance,morph:useMorph,choreography });
            if(!loaded||revision!==request){
                if(!loaded&&revision===request)status.textContent=automatic?"Cycle paused; current model retained.":"Model selection cancelled.";
                return false;
            }
            key = nextKey;
            currentSource = source;
            if (preset && !useMorph) {
                view.setOrientation(...(saved?.orientation ?? preset.orientation));
            }
            view.configureAutoReturn(preset?{x:preset.orientation[0],y:preset.orientation[1],z:preset.orientation[2]}:null,recovery);
            view.cycle.select(key);
            syncPlayback(); sync(); onLoad();
            status.textContent = `${preset?.name ?? source.name} · ${view.animated.clips.length} clips · ${view.animated.preparationMs.toFixed(0)} ms surface preparation`;
            return true;
        } catch (e) { if (revision === request) status.textContent = e.message;return false; }
    }
    host.querySelectorAll("[data-creature]").forEach(button => button.addEventListener("click", () => {
        const preset = creaturePresets[button.dataset.creature]; load(preset.url, button.dataset.creature, preset);
    }, { signal }));
    host.querySelectorAll("[data-morph-creature]").forEach(button=>button.addEventListener("click",()=>{
        const id=button.dataset.morphCreature;load(creaturePresets[id].url,id,creaturePresets[id],{morph:true});
    },{signal}));
    for(const field of ["mode","duration","rotation","strength","axis","direction","stagger","flare"])listen(`morph-${field}`,"input",e=>{
        choreography[field]=["mode","axis"].includes(field)?e.target.value:Number(e.target.value);
        const output=get(`morph-${field}-value`);if(output)output.textContent=e.target.value;
    });
    for(const [id,field] of [["enabled","enabled"],["delay","idleDelay"],["duration","duration"]])listen(`return-${id}`,"change",e=>{
        const value=field==="enabled"?e.target.checked:e.target.valueAsNumber;
        try { view.orientationRecovery?.configure({[field]:value});recovery[field]=value;view.invalidate(); }
        catch(error){status.textContent=error.message;}
        syncDefaults();
    });
    listen("cycle-enabled","change",e=>{view.cycle.configure({enabled:e.target.checked&&!view.motion.matches,paused:false});view.invalidate();refresh();});
    listen("cycle-pause","click",()=>{view.cycle.configure({paused:!view.cycle.paused});view.invalidate();refresh();});
    for(const id of ["lumiraptor","skywhale"])listen(`cycle-${id}`,"change",e=>{
        try{view.cycle.configure({[id]:e.target.valueAsNumber});}catch(error){e.target.value=view.cycle.hold[id];status.textContent=error.message;}
    });
    listen("file", "change", e => { const file = e.target.files[0]; e.target.value = ""; if (file) load(file, null); });
    listen("clip", "change", e => { view.setAnimationClip(e.target.value); refresh(); });
    listen("play", "click", () => {
        if (!view.animated.playing && view.animated.time >= view.animated.duration) view.seekAnimation(0);
        view.configureAnimation({ playing: !view.animated.playing }); refresh();
    });
    listen("restart", "click", () => { view.seekAnimation(0); refresh(); });
    listen("time", "input", e => { view.configureAnimation({ playing: false }); view.seekAnimation(e.target.valueAsNumber); refresh(); });
    listen("speed", "input", e => { view.configureAnimation({ speed: e.target.valueAsNumber }); get("speed-value").textContent = `${e.target.value}×`; });
    listen("loop", "change", e => view.configureAnimation({ loop: e.target.checked }));
    listen("frequency", "change", e => view.configureAnimation({ frequency: Number(e.target.value) }));
    listen("root", "change", e => view.configureAnimation({ lockRoot: e.target.checked }));
    listen("presentation", "change", e => view.setMeshInspection(e.target.value === "mesh"));
    listen("accent", "change", e => view.configureMaterialAccent({ materialAccent: e.target.checked }));
    for (const [id, name] of [["brightness", "accentBrightness"], ["glow", "accentGlow"]]) listen(id, "input", e => {
        view.configureMaterialAccent({ [name]: e.target.valueAsNumber }); get(`${id}-value`).textContent = `${e.target.value}×`;
    });
    return { refresh, reseed() { if (currentSource && view.animated) load(currentSource, key, creaturePresets[key]); },
        leave() { save(); request++;view.cycle.configure({enabled:false});
            if(previousMotion&&view.animated)view.configure(previousMotion);
            view.configureAutoReturn(null);key = null; currentSource = null; controls.disabled = true; get("clip").replaceChildren(); },
        reset() { if (!view.animated) return;
            pauseAuto();Object.assign(choreography,orbit3DDefaults);Object.assign(recovery,autoReturnDefaults);syncDefaults();
            if (creaturePresets[key]) { view.configure(creaturePresets[key].appearance); view.setOrientation(...creaturePresets[key].orientation); }
            if(view.orientationRecovery)view.orientationRecovery.configure(recovery);
            view.setAnimationClip(creaturePresets[key]?.clip??view.animated.clips[0].name);view.seekAnimation(0);
            view.configureAnimation({ playing: true, loop: true, speed: 1, frequency: 60, lockRoot: true });
            view.configureMaterialAccent(creaturePresets[key]?.material??{ materialAccent: true, accentBrightness: 1, accentGlow: 1 }); view.setMeshInspection(false); syncPlayback(); } };
}
