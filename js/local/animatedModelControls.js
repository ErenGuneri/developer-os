import { creaturePresets } from "./animatedModelPresets.js";

const appearanceKeys = ["distance", "fov", "zoom", "radius", "baseColor", "accentColor", "brightness", "opacity", "glowIntensity", "glowRadius", "lighting", "frontOnly", "depthShading", "depthSort", "sizeByDepth"];
export function animatedModelControls(view, { seed, beforeLoad, onLoad, sync, signal }) {
    const get = id => document.getElementById(`animated-${id}`), host = get("models"), controls = get("controls"), status = get("status");
    const presets = new Map(); let key = null, currentSource = null, request = 0, fallbackMessage = null;
    const listen = (id, event, fn) => get(id).addEventListener(event, fn, { signal });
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
        controls.disabled = !a;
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
    async function load(source, nextKey, preset) {
        save(); const revision = ++request; fallbackMessage = null; beforeLoad(); status.textContent = "Loading animated surface…";
        try {
            const saved = presets.get(nextKey);
            if (!await view.loadGLB(source, { seed: seed(), clip: saved?.clip ?? preset?.clip }) || revision !== request) return;
            key = nextKey;
            currentSource = source;
            if (preset) {
                view.configure(saved?.appearance ?? preset.appearance);
                view.setOrientation(...(saved?.orientation ?? preset.orientation));
            }
            if (saved) { view.configureAnimation(saved.playback); view.configureMaterialAccent(saved.accents); view.seekAnimation(saved.time); }
            syncPlayback(); sync(); onLoad();
            status.textContent = `${preset?.name ?? source.name} · ${view.animated.clips.length} clips · ${view.animated.preparationMs.toFixed(0)} ms surface preparation`;
        } catch (e) { if (revision === request) status.textContent = e.message; }
    }
    host.querySelectorAll("[data-creature]").forEach(button => button.addEventListener("click", () => {
        const preset = creaturePresets[button.dataset.creature]; load(preset.url, button.dataset.creature, preset);
    }, { signal }));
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
        leave() { save(); request++; key = null; currentSource = null; controls.disabled = true; get("clip").replaceChildren(); },
        reset() { if (!view.animated) return;
            if (creaturePresets[key]) { view.configure(creaturePresets[key].appearance); view.setOrientation(...creaturePresets[key].orientation); }
            view.configureAnimation({ playing: true, loop: true, speed: 1, frequency: 60, lockRoot: true });
            view.configureMaterialAccent({ materialAccent: true, accentBrightness: 1, accentGlow: 1 }); view.setMeshInspection(false); syncPlayback(); } };
}
