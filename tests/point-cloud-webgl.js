import { PointCloudCanvas, pointCloudSettings } from "../js/local/PointCloudCanvas.js";
import { normalizeCloud, createProjectionBuffer, projectCloud } from "../js/local/PointCloudProjection.js";
import { PointCloudRenderer } from "../js/local/PointCloudRenderer.js";

const checks = [];
const check = (ok, label) => { if (!ok) throw new Error(label); checks.push(label); };
const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
const wait = async (predicate, label) => {
    for (let i = 0; i < 300; i++) { if (predicate()) return; await tick(); }
    throw new Error(label);
};
const model = normalizeCloud([{ x: 0, y: 0, z: 1, color: "#ee2233" }, { x: 0, y: 0, z: -1, color: "#1155ee" }]);
const pose = { x: 0, y: 0, z: 0 };
function makeView(options) {
    const stage = document.createElement("div");
    stage.style.cssText = "position:relative;width:180px;height:140px";
    const canvas = document.createElement("canvas");
    canvas.className = "point-cloud-canvas";
    stage.append(canvas); document.body.prepend(stage);
    const view = new PointCloudCanvas(canvas, options);
    view.setModel(model);
    return { stage, view };
}

async function fallbackChecks() {
    let fetched = 0;
    const { stage, view } = makeView({ rendererMode: "canvas", loadGPU: async () => { fetched++; throw new Error("fixture blocked WebGL"); } });
    try {
        await wait(() => !view.needsFrame, "Canvas becomes idle");
        check(fetched === 0 && view.activeRenderer === "canvas", "Canvas mode never imports the GPU backend");
        view.configure({ rendererMode: "three" });
        await wait(() => view.backendError && !view.needsFrame, "initialization failure");
        check(fetched === 1 && view.activeRenderer === "canvas" && view.backendError.includes("blocked"), "initialization failure falls back once");
        check(view.model === model && view.canvas.width > 0, "fallback retains the model and Canvas backing");
    } finally { view.dispose(); stage.remove(); }
    let finish;
    const pending = makeView({ rendererMode: "three", loadGPU: () => new Promise(resolve => { finish = resolve; }) });
    await wait(() => !!finish, "delayed GPU loader called");
    pending.view.dispose(); pending.stage.remove();
    finish({ ThreePointCloudRenderer: class { constructor() { throw new Error("late GPU construction"); } } });
    await tick();
    check(!pending.view.gpu && !pending.view.backendError && !pending.view.canvas.width, "disposing cancels the pending backend activation");
}

async function rasterChecks(ThreePointCloudRenderer) {
    const element = document.createElement("canvas"), cpuCanvas = document.createElement("canvas");
    const gpu = new ThreePointCloudRenderer(element, undefined, { readback: true });
    cpuCanvas.width = cpuCanvas.height = 160;
    const cpu = new PointCloudRenderer(cpuCanvas);
    const settings = { ...pointCloudSettings, radius: 3, opacity: 0.78, count: 2, glowRadius: 6, glowIntensity: 0.7, depthShading: false, lighting: false };
    const gl = gpu.renderer.getContext(), output = new Uint8Array(4);
    const pixel = (x, y) => { gl.readPixels(x, 159 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, output); return Array.from(output); };
    try {
        gpu.draw(model, pose, settings, 160, 160, 1);
        const sorted = pixel(80, 80);
        check(gpu.drawCalls === 1 && sorted[0] > sorted[2] && sorted[3] > 200, "one blended GPU draw orders the near red point on top");
        const geometry = gpu.points.geometry, attribute = geometry.attributes.position, index = geometry.index, version = index.version;
        const projected = projectCloud(model, pose, settings, 160, 160, 2, createProjectionBuffer(), settings);
        cpu.draw(projected.reverse(), settings, 160, 160, 1);
        const reference = cpuCanvas.getContext("2d").getImageData(80, 80, 1, 1).data;
        check(Math.abs(sorted[3] - reference[3]) < 5 && Math.abs(sorted[0] - reference[0] * reference[3] / 255) < 9,
            "GPU body color and opacity match the Canvas reference");
        const halo = pixel(85, 80);
        gpu.draw(model, pose, { ...settings, glowIntensity: 0 }, 160, 160, 1);
        check(halo[2] > halo[0] && halo[3] > pixel(85, 80)[3], "analytic glow keeps the blue halo when enabled");
        check(index.version === version, "appearance-only changes reuse point and index data");
        check(gpu.draw(model, pose, { ...settings, opacity: 0 }, 160, 160, 1) === 0 && gpu.points.geometry === geometry,
            "zero opacity changes draw range without replacing point buffers");
        gpu.draw(model, pose, { ...settings, depthSort: false }, 160, 160, 1);
        const source = pixel(80, 80);
        check(source[2] > source[0], "unsorted transparency uses source order");
        gpu.draw(model, { x: 0, y: Math.PI, z: 0 }, settings, 160, 160, 1);
        check(gpu.points.geometry === geometry && geometry.attributes.position === attribute && geometry.index === index && index.version > version,
            "rotation updates order without uploading XYZ again");
        const offCenter = normalizeCloud([{ x: 1, y: 0.5, z: 0 }, { x: -1, y: -0.5, z: 0 }]);
        for (const projection of ["orthographic", "perspective"]) {
            const state = { ...settings, projection, glowIntensity: 0 };
            const point = projectCloud(offCenter, pose, state, 160, 160, 2, createProjectionBuffer())[0];
            gpu.draw(offCenter, pose, state, 160, 160, 1);
            check(pixel(Math.floor(point.x), Math.floor(point.y))[3] > 100, `${projection} matches CPU screen coordinates`);
        }
        const face = normalizeCloud([{ x: 0, y: 0, z: 0, normal: [0, 0, -1] }]);
        gpu.draw(face, pose, { ...settings, frontOnly: true }, 160, 160, 1);
        check(pixel(80, 80)[3] === 0, "GPU front-only shading rejects back-facing normals");
    } finally { gpu.dispose(); cpu.dispose(); }
    check(element.width === 0, "GPU disposal releases its backing element");
}

async function lifecycleChecks(activePointCloudContexts) {
    const a = makeView({ rendererMode: "three" }), b = makeView({ rendererMode: "three" });
    try {
        await wait(() => a.view.gpu && b.view.gpu && !a.view.dirty && !b.view.dirty, "two GPU instances render");
        check(activePointCloudContexts() === 2 && a.view.gpu !== b.view.gpu, "two GPU instances have separate backed resources");
        const asset = await fetch("./fixtures/beacon.obj").then(response => response.text());
        check(await a.view.load(new File([asset], "beacon.obj")), "GPU view accepts the existing OBJ loader");
        await wait(() => a.view.gpu.count === a.view.settings.count, "OBJ buffers uploaded");
        a.view.setOrientation(0.7, -0.8, 0.2);
        const position = a.view.orientation.y, artifact = a.view.model, oldCanvas = a.view.canvas;
        a.view.configure({ rendererMode: "canvas", glowIntensity: 0.3 });
        await wait(() => !a.view.needsFrame, "Canvas backend settled");
        check(!a.view.gpu && activePointCloudContexts() === 1 && a.view.model === artifact &&
            a.view.orientation.y === position && a.view.settings.glowIntensity === 0.3 && oldCanvas === a.view.canvas,
            "renderer switches retain import, pose, appearance and pointer canvas");
        a.view.configure({ rendererMode: "three", quality: "economy" });
        await wait(() => a.view.gpu && !a.view.dirty, "GPU backend resumes");
        const view = a.view, initial = view.gpu.canvas.width;
        check(view.dpr === 1 && initial === view.width, "quality preset caps backing DPR without reducing count");
        view.setLayoutPaused(true);
        a.stage.style.width = "240px";
        await tick(); await tick();
        check(view.gpu.canvas.width === initial, "GPU backing size freezes during camera layout");
        view.setLayoutPaused(false);
        await wait(() => view.gpu.canvas.width === 240, "GPU final backing resize");
        check(view.model === artifact && view.gpu.count === view.settings.count, "resize preserves full buffered model and count");
        a.view.setVisible(false, true);
        check(view.gpu && !view.needsFrame, "hiding animation can retain the exact last bitmap without drawing");
        a.view.setVisible(false);
        check(!view.gpu && !view.needsFrame && activePointCloudContexts() === 1, "minimize releases its context and stops animation");
        a.view.setVisible(true);
        await wait(() => view.gpu && !view.dirty, "GPU restores a minimized view");
        const extension = view.gpu.renderer.getContext().getExtension("WEBGL_lose_context");
        extension.loseContext();
        await wait(() => view.backendError && !view.gpu, "context loss switches to Canvas");
        check(view.activeRenderer === "canvas" && view.model === artifact && activePointCloudContexts() === 1,
            "context loss preserves scene and the other active GPU view");
    } finally {
        for (const { view, stage } of [a, b]) { view.dispose(); stage.remove(); }
    }
    check(activePointCloudContexts() === 0, "cleanup releases all GPU contexts");
}

async function windowChecks() {
    const frame = document.querySelector("iframe");
    await new Promise(resolve => { frame.onload = resolve; frame.src = "../index.html?boot=off&cloud=preview"; });
    const browser = frame.contentWindow;
    const ready = new Promise(resolve => browser.addEventListener("webgl-test-ready", event => resolve(event.detail), { once: true }));
    const script = browser.document.createElement("script");
    script.type = "module";
    script.textContent = 'import {pointCloudPreviewViews} from "./js/local/pointCloudWindow.js"; dispatchEvent(new CustomEvent("webgl-test-ready",{detail:pointCloudPreviewViews}));';
    browser.document.head.append(script);
    const [a, b] = await ready; script.remove();
    const open = entry => { entry.view.configure({ rendererMode: "three" }); entry.entry.launcher.click(); };
    open(a); open(b);
    await wait(() => a.view.gpu && b.view.gpu && a.entry.preview.opacity === 1 && b.entry.preview.opacity === 1, "two window labs initialize WebGL");
    const action = name => a.entry.preview.panel.querySelector(`[data-window-action="${name}"]`).click();
    const buffer = a.view.gpu.canvas.width;
    action("maximize"); await tick();
    if (!browser.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        await wait(() => a.view.layoutPaused, "GPU fullscreen update enters the layout pause");
        check(a.view.layoutPaused && a.view.gpu.canvas.width === buffer, "real fullscreen transition preserves the GPU backing in flight");
    }
    await wait(() => a.entry.preview.panel.dataset.fullscreen === "full" && !a.view.layoutPaused && !a.view.pendingSize, "GPU fullscreen reaches stable reflow");
    check(!b.view.gpu && a.view.gpu.canvas.width === Math.round(a.view.width * a.view.dpr), "fullscreen releases the obscured context and commits DPR dimensions");
    action("maximize");
    await wait(() => b.view.gpu && !a.view.layoutPaused, "other window restores its context");
    const model = a.view.model;
    action("minimize"); await wait(() => !a.view.gpu, "minimize releases window context");
    a.entry.launcher.click(); await wait(() => a.view.gpu, "restored window reacquires context");
    action("close"); await wait(() => !a.view.gpu, "close releases window context");
    a.entry.launcher.click(); await wait(() => a.view.gpu, "reopened window reacquires context");
    check(a.view.model === model && a.view.gpu !== b.view.gpu, "minimize and close/reopen preserve independent WebGL scenes");
}

const result = document.getElementById("result");
try {
    await fallbackChecks();
    const probe = document.createElement("canvas").getContext("webgl2");
    if (!probe) {
        result.textContent = `SKIP WebGL 2 unavailable; PASS (${checks.length}) fallback checks`;
    } else {
        probe.getExtension("WEBGL_lose_context")?.loseContext();
        const { ThreePointCloudRenderer, activePointCloudContexts } = await import("../js/local/ThreePointCloudRenderer.js");
        await rasterChecks(ThreePointCloudRenderer);
        await lifecycleChecks(activePointCloudContexts);
        await windowChecks();
        result.textContent = `PASS (${checks.length})\n${checks.join("\n")}`;
    }
} catch (error) { result.textContent = `FAIL: ${error.stack}\n${checks.join("\n")}`; }
