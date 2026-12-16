import { PointCloudCanvas, pointCloudSettings } from "./PointCloudCanvas.js";
import { pointLimit } from "./PointCloudProjection.js";
import { proceduralCloud } from "./PointCloudSources.js";
import { PointCloudHandoff } from "./PointCloudHandoff.js";
import { animatedModelControls } from "./animatedModelControls.js";

const cameraFields = [
    ["projection", "Projection", ["perspective", "orthographic"]],
    ["x", "X rotation", -180, 180, 1], ["y", "Y rotation", -180, 180, 1], ["z", "Z rotation", -180, 180, 1],
    ["distance", "Camera distance", 0.2, 12, 0.05], ["fov", "Field of view", 15, 95, 1], ["zoom", "Zoom", 0.2, 4, 0.05],
    ["motionMode", "Motion", ["manual", "auto", "follow"]], ["speed", "Rotation speed (rad/s)", 0, 3, 0.05]
];
const appearanceFields = [
    ["count", "Point budget", 100, pointLimit, 100], ["radius", "Radius (px)", 0.2, 4, 0.05],
    ["baseColor", "Base color", "color"], ["accentColor", "Accent color", "color"],
    ["brightness", "Brightness", 0, 2, 0.05], ["opacity", "Opacity", 0, 1, 0.01],
    ["glowIntensity", "Glow intensity", 0, 1, 0.01], ["glowRadius", "Glow radius (px)", 0, 16, 0.5],
    ["depthShading", "Depth shading", "checkbox"], ["sizeByDepth", "Perspective sizing", "checkbox"],
    ["depthSort", "Far-to-near sorting", "checkbox"], ["lighting", "Normal lighting", "checkbox"],
    ["frontOnly", "Front-facing normals only", "checkbox"]
];
const performanceFields = [
    ["rendererMode", "Renderer", ["auto", "three", "canvas"]],
    ["quality", "Quality", ["native", "balanced", "economy"]]
];
const optionLabels = { perspective: "Perspective", orthographic: "Orthographic", manual: "Manual", auto: "Auto", follow: "Pointer follow",
    three: "Three.js", canvas: "Canvas 2D", native: "Native DPR", balanced: "Balanced · DPR ≤ 1.5", economy: "Economy · DPR ≤ 1" };
const angles = ["x", "y", "z"];
const get = id => document.getElementById(id);
const form = get("cloud-controls"), object = get("cloud-object"), seed = get("cloud-seed");
const status = get("cloud-status"), stat = get("cloud-stat");
const fields = new Map(), events = new AbortController();
let file = null, revision = 0;
let animatedControls, lastReport = -Infinity;
const performanceStatus = Object.fromEntries(["renderer", "fps", "percentiles", "budget", "resolution", "draw-calls", "backend-status"].map(key => [key, get(`cloud-${key}`)]));
function report(key, text) {
    const element = performanceStatus[key];
    if (element.textContent !== text) element.textContent = text;
}
const view = new PointCloudCanvas(get("cloud-canvas"), { onRender: (count, cloud) => {
    const now = performance.now();
    if (now - lastReport < 250 && (cloud.needsFrame || cloud.drag)) return;
    lastReport = now;
    const { width, height, settings } = cloud;
    const total = cloud.model.presentation ? cloud.model.activeCount : Math.min(settings.count, cloud.model.length);
    const text = `${count.toLocaleString()} / ${total.toLocaleString()} ${cloud.gpu ? "submitted" : "visible"} · ${Math.round(width)} × ${Math.round(height)} CSS px · ${settings.projection}`;
    if (stat.textContent !== text) stat.textContent = text;
    const backing = cloud.gpu?.canvas ?? cloud.canvas;
    const frames = cloud.frames.summary;
    report("renderer", cloud.gpu ? "Three.js" : "Canvas 2D");
    report("resolution", `${backing.width} × ${backing.height} px`);
    report("budget", `${settings.count.toLocaleString()} / ${total.toLocaleString()}`);
    report("draw-calls", cloud.gpu ? String(cloud.gpu.drawCalls) : "—");
    report("fps", frames ? `${(1000 / frames.mean).toFixed(1)} FPS · ${frames.mean.toFixed(1)} ms` : cloud.needsFrame || cloud.drag ? "Measuring…" : "Idle");
    report("percentiles", frames ? `${frames.median.toFixed(1)} / ${frames.p95.toFixed(1)} ms` : "—");
    report("backend-status", cloud.backendError ? `Canvas fallback · ${cloud.backendError}` : cloud.loadingGPU ? "Loading Three.js…" : "");
    sync(["x", "y", "z", "zoom"]);
    animatedControls?.refresh();
} });
const handoff = new PointCloudHandoff(view);
animatedControls = animatedModelControls(view, {
    seed: () => seed.valueAsNumber, signal: events.signal, sync,
    beforeLoad: () => { handoff.cancel(); revision++; file = null; },
    onLoad: () => { object.value = ""; get("cloud-handoff").disabled = true; status.textContent = "Animated surface"; }
});

function addFields(section, definitions) {
    for (const [key, name, type, max, step] of definitions) {
        const label = document.createElement("label");
        const input = document.createElement(Array.isArray(type) ? "select" : "input");
        input.name = key;
        const caption = document.createElement("span");
        caption.textContent = name;
        const output = document.createElement("output");
        if (Array.isArray(type)) {
            input.className = "ui-input";
            for (const value of type) input.add(new Option(key === "motionMode" && value === "auto" ? "Auto-rotate" : optionLabels[value], value));
        } else if (typeof type === "number") {
            input.type = "range";
            input.min = type; input.max = max; input.step = step;
            caption.append(output);
        } else {
            input.type = type;
            label.className = type === "checkbox" ? "ui-check" : "ui-field";
            if (type === "color") input.className = "ui-color";
        }
        if (input.type === "checkbox") label.append(input, caption);
        else label.append(caption, input);
        section.append(label);
        fields.set(key, { input, output });
    }
}

function sync(keys = fields.keys()) {
    for (const key of keys) {
        const { input, output } = fields.get(key);
        let value = view.settings[key];
        if (angles.includes(key)) {
            const degrees = view.orientation[key] * 180 / Math.PI;
            value = Math.round(((degrees + 180) % 360 + 360) % 360 - 180);
        }
        if (input.type === "checkbox") input.checked = value;
        else if (input.value !== String(value)) input.value = value;
        if (input.type === "range") output.textContent = Number(value.toFixed(2));
    }
}

function listen(element, event, callback) { element.addEventListener(event, callback, { signal: events.signal }); }
function generate() {
    const next = proceduralCloud(object.value, undefined, seed.valueAsNumber);
    animatedControls?.leave(); get("cloud-handoff").disabled = false;
    view.setModel(next);
    status.textContent = object.selectedOptions[0].text;
}
async function load(asset) {
    handoff.cancel();
    animatedControls.leave();
    const request = ++revision;
    status.textContent = "Loading local model…";
    try {
        if (await view.load(asset, { seed: seed.valueAsNumber }) && request === revision) {
            object.value = "";
            get("cloud-handoff").disabled = false;
            status.textContent = asset.name;
        }
    } catch (error) {
        if (request === revision) status.textContent = error.message;
    }
}

addFields(get("cloud-camera-fields"), cameraFields);
addFields(get("cloud-appearance-fields"), appearanceFields);
addFields(get("cloud-performance-fields"), performanceFields);
sync();
generate();
listen(form, "input", event => {
    const { name, value, checked, type, valueAsNumber } = event.target;
    if (!fields.has(name)) return;
    view.cycle?.configure({paused:true});
    handoff.cancel();
    if (angles.includes(name)) {
        view.setOrientation(...angles.map(key => key === name ? valueAsNumber * Math.PI / 180 : view.orientation[key]));
        view.inspectOrientation();
    } else view.configure({ [name]: type === "checkbox" ? checked : type === "range" ? valueAsNumber : value });
    sync([name]);
});
listen(form, "reset", event => {
    event.preventDefault();
    handoff.cancel();
    view.configure(pointCloudSettings);
    view.resetView();
    animatedControls.reset();
    sync();
});
listen(object, "change", () => {
    handoff.cancel(); revision++; file = null;
    try { generate(); } catch (error) { status.textContent = error.message; }
});
listen(get("cloud-file"), "change", event => {
    const asset = event.target.files[0];
    event.target.value = "";
    if (asset) { file = asset; load(asset); }
});
listen(seed, "change", () => {
    handoff.cancel();
    if (view.animated) animatedControls.reseed();
    else if (file) load(file);
    else {
        try { generate(); } catch (error) { status.textContent = error.message; }
    }
});
listen(get("cloud-reset-view"), "click", () => { handoff.cancel(); view.resetView(); sync(); });
listen(get("cloud-handoff"), "click", () => {
    if (!handoff.start()) status.textContent = "Frame a visible model before morphing.";
});
listen(window, "pagehide", event => {
    if (!event.persisted) {
        events.abort(); handoff.cancel(); view.dispose(); file = null;
    }
});

export { view, handoff };
