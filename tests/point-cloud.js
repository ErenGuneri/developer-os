import { normalizeCloud, rotationMatrix, createProjectionBuffer, projectCloud, projectedShape, sortPointDepth, pointCameraDefaults } from "../js/local/PointCloudProjection.js";
import { parseOBJ, parsePointJSON, proceduralCloud, sampleSurface, pointCloudLimits } from "../js/local/PointCloudSources.js";
import { PointCloudCanvas, pointCloudSettings } from "../js/local/PointCloudCanvas.js";
import { PointCloudRenderer } from "../js/local/PointCloudRenderer.js";
import { localParticleScheduler } from "../js/local/LocalParticleScheduler.js";

const checks = [];
const check = (result, name) => { if (!result) throw new Error(name); checks.push(name); };
const close = (a, b, epsilon = 1e-6) => Math.abs(a - b) < epsilon;
const throws = fn => { try { fn(); return false; } catch { return true; } };
const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
async function waitFor(predicate, name) {
    for (let i = 0; i < 420; i++) { if (predicate()) return; await tick(); }
    throw new Error(name);
}
const zero = { x: 0, y: 0, z: 0 };
const rawPoint = (x, y, z, extras) => ({ x, y, z, opacity: 1, ...extras });
const fixture = () => fetch("./fixtures/beacon.obj").then(response => response.text());

async function mathAndSources() {
    const rightAngle = Math.PI / 2;
    const x = rotationMatrix(rightAngle, 0, 0), y = rotationMatrix(0, rightAngle, 0), z = rotationMatrix(0, 0, rightAngle);
    check(close(x[4], 0) && close(x[7], 1) && close(y[6], -1) && close(z[3], 1), "right-handed X, Y and Z rotations");
    const model = normalizeCloud([rawPoint(4, 3, -7), rawPoint(8, 5, -7, { normal: [0, 0, 2] })]);
    check(close(model[0].x, -model[1].x) && close(model[1].x / model[1].y, 2) && close(Math.hypot(model[1].x, model[1].y), 1), "centered uniform normalization");
    check(Object.isFrozen(model) && Object.isFrozen(model[1]) && Object.isFrozen(model[1].normal) && model[1].normal[2] === 1, "immutable normalized identities and normals");
    check(throws(() => normalizeCloud([rawPoint(Infinity, 0, 0)])), "invalid model coordinate rejected");
    const camera = { ...pointCameraDefaults, distance: 4, fov: 90 };
    const buffer = createProjectionBuffer();
    const points = [rawPoint(1, 0, 0, { id: 0 }), rawPoint(1, 0, 1, { id: 1 }), rawPoint(0, 1, 0, { id: 2 })];
    const project = (source, cam = camera, width = 200, height = 200, options) =>
        projectCloud(source, zero, cam, width, height, source.length, buffer, options);
    let visible = project(points);
    check(close(visible[0].x, 122) && close(visible[1].x, 100 + 88 / 3) && close(visible[2].y, 78), "known perspective CSS coordinates");
    check(visible[1].size > visible[0].size && visible[1].depthCue > visible[0].depthCue, "near-point perspective size and brightness cues");
    const record = visible[0];
    visible = project(points, { ...camera, projection: "orthographic" }, 400, 200);
    check(close(visible[0].x, 222) && close(visible[1].x, 222) && close(visible[2].y, 78), "orthographic depth independence and wide aspect");
    check(record === visible[0] && visible[0].point === points[0], "projection buffers preserve references");
    sortPointDepth(visible);
    check(visible.map(p => p.id).join() === "0,2,1", "far-to-near sorting with deterministic ties");
    check(projectedShape(visible, 400, 200).aspect === 2, "renderer-neutral 2D snapshot");
    visible = project([rawPoint(0, 0, 3.9), rawPoint(0, 0, 5), rawPoint(NaN, 0, 0), rawPoint(0, 0, 3.8)]);
    check(visible.length === 1 && close(visible[0].depth, 0.2), "near-plane, behind-camera and invalid-coordinate clipping");
    visible = project([rawPoint(0, 0, 0, { normal: [0, 0, -1] }), rawPoint(0, 0, 0, { normal: [0, 0, 1] })], camera, 200, 200, { frontOnly: true, lighting: true });
    check(visible.length === 1 && visible[0].light > 0.8, "normal lighting and front-only selection");
    const quad = "v 0 0 0\nv 2 0 0\nv 2 2 0\nv 0 2 0\nvn 0 0 2\nf -4//-1 -3//-1 -2//-1 -1//-1";
    const concave = "v 0 0 0\nv 3 0 0\nv 3 3 0\nv 1 1 0\nv 0 3 0\nf 1 2 3 4 5";
    const obj = parseOBJ(quad);
    check(obj.length === 2 && obj.every(t => t.normals[0][2] === 1) && parseOBJ(concave).length === 3, "OBJ positive/negative indices, normals and concave triangulation");
    check(["v NaN 0 0", "v 0 0 0\nf 0 1 1", "v 0 0 0\nf -2 -1 -1", "v 0 0 0\nf 1// 1 1", "v 0 0 0\nf 1 1 2",
        "v 0 0 0\nf 1//1 1 1"].every(text => throws(() => parseOBJ(text))), "malformed OBJ faces and indices rejected");
    check(throws(() => parseOBJ("v 0 0 0\nv 4 3 0\nv 0 3 0\nv 2 0 0\nf 1 2 3 4")), "self-crossing OBJ polygon rejected");
    const two = [{ positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] }, { positions: [[8, 0, 0], [10, 0, 0], [8, 2, 0]] }];
    const sample = sampleSurface(two, 1000, 45);
    check(sample.filter(p => p.x > 0).length === 800 && JSON.stringify(sample) === JSON.stringify(sampleSurface(two, 1000, 45)) &&
        sample[0].x !== sampleSurface(two, 1000, 46)[0].x, "area-weighted stratified barycentric distribution and seed reproducibility");
    for (const shape of ["sphere", "cube", "torus", "cylinder", "helix"]) {
        const cloud = proceduralCloud(shape, 420);
        check(cloud.length === 420 && cloud.every(p => p.normal && Number.isFinite(p.z)) && new Set(cloud.map(p => p.id)).size === 420, `${shape} samples a real surface`);
    }
    const mesh = sampleSurface(parseOBJ(await fixture()), 2200);
    check(mesh.length === 2200 && mesh.some(p => p.z > 0.2) && mesh.some(p => p.z < -0.2), "original OBJ fixture samples volume-facing surfaces");
    const json = parsePointJSON('{"points":[{"x":1,"y":2,"z":3,"normal":[0,1,0],"accent":true,"opacity":0.5,"color":"#2585ff"}]}');
    check(json[0].accent && json[0].opacity === 0.5 && json[0].color === "#2585ff" &&
        throws(() => parsePointJSON('{"points":[{"x":0,"y":0,"z":0,"opacity":2}]}')) &&
        throws(() => parsePointJSON('{"points":[{"x":"0","y":0,"z":0}]}')), "JSON appearance and strict validation");
}

function canvasFixture() {
    const div = document.createElement("div");
    div.style.cssText = "position:relative;width:320px;height:240px";
    const canvas = document.createElement("canvas");
    canvas.className = "point-cloud-canvas";
    div.append(canvas); document.body.prepend(div);
    return { div, canvas };
}

async function lifecycle() {
    const { div, canvas } = canvasFixture();
    const view = new PointCloudCanvas(canvas, { external: true, count: 400, rendererMode: "canvas" });
    try {
        view.setModel(proceduralCloud("cube", 900));
        view.render();
        const model = view.model, ids = view.project().map(p => p.id).sort((a, b) => a - b);
        view.setOrientation(0, 0.2, 0.1); view.render();
        check(view.model === model && view.project().map(p => p.id).sort((a, b) => a - b).join() === ids.join(), "live rotations preserve model and sampled point identities");
        view.configure({ glowIntensity: 0.2 });
        view.render();
        const glow = view.renderer.glow;
        view.setOrientation(0, 0.3, 0); view.render();
        check(glow && view.renderer.glow === glow, "glow sprite cached across rotation");
        const start = canvas.width;
        view.setLayoutPaused(true);
        view.pendingSize = { width: 510, height: 350 };
        view.update(0.03);
        check(canvas.width === start && view.width === 320, "backing store freezes during layout animation");
        div.style.width = "370px";
        view.setLayoutPaused(false);
        view.update(0.03);
        check(view.width === 370 && canvas.width === Math.round(370 * devicePixelRatio) && view.model === model, "final DPR reflow retains the model");
        div.style.transform = "scale(1.5)"; div.style.transformOrigin = "top left";
        const rect = canvas.getBoundingClientRect();
        const local = view.screenToLocal(rect.left + rect.width * 0.25, rect.top + rect.height * 0.75);
        check(close(local.x, view.width / 4) && close(local.y, view.height * 0.75), "inverse pointer coordinates under HTML scale");
        canvas.setPointerCapture = id => { canvas.captured = id; };
        canvas.hasPointerCapture = id => canvas.captured === id;
        canvas.releasePointerCapture = () => { canvas.captured = null; };
        const pointer = (name, x, id = 7, type = "touch") => canvas.dispatchEvent(new PointerEvent(name,
            { pointerId: id, pointerType: type, button: 0, clientX: rect.left + x, clientY: rect.top + 30 }));
        pointer("pointerdown", 30);
        pointer("pointermove", 60, 8);
        check(close(view.orientation.y, 0.3) && canvas.captured === 7, "second touch cannot rotate captured drag");
        pointer("pointermove", 90);
        check(view.orientation.y > 0.3, "touch drag rotates using local coordinates");
        pointer("pointerup", 90);
        const afterDrag = view.orientation.y;
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        view.update(0.05);
        check(reduced ? view.orientation.y === afterDrag : view.orientation.y > afterDrag, "inertia respects reduced motion");
        view.configure({ motionMode: "auto" });
        const beforeAuto = view.orientation.y;
        view.update(0.04); view.render();
        check(reduced ? view.orientation.y === beforeAuto && !view.needsFrame : view.orientation.y !== beforeAuto, "auto rotation respects reduced motion");
        view.configure({ motionMode: "follow" });
        pointer("pointermove", 25, 9, "mouse");
        view.update(0.04); view.render();
        check(reduced ? view.follow.y === 0 : view.follow.y < 0, "pointer follow is optional and disabled by reduced motion");
        canvas.dispatchEvent(new PointerEvent("pointerleave"));
        for (let i = 0; i < 90; i++) { view.update(0.04); view.render(); }
        check(view.follow.y === 0 && !view.needsFrame, "pointer-follow settles and stops scheduling");
        view.configure({ motionMode: "auto" });
        view.setVisible(false);
        const paused = view.orientation.y;
        view.update(0.05);
        check(view.orientation.y === paused && !view.needsFrame, "hidden views pause their motion");
        view.setVisible(true); view.intersecting = false; view.update(0.05);
        check(view.orientation.y === paused && !view.needsFrame, "offscreen views cannot schedule frames");
        view.intersecting = true;
        const testFile = new File(['{"points":[{"x":1,"y":0,"z":1}]}'], "point.json");
        check(await view.load(testFile) && view.model.length === 1, "native local JSON file read");
        const previous = view.model;
        let invalid = 0;
        for (const file of [new File(["{x"], "bad.json"), new File(["data"], "asset.fbx"),
            new File([new Uint8Array(pointCloudLimits.bytes + 1)], "big.obj")]) {
            try { await view.load(file); } catch { invalid++; }
        }
        check(invalid === 3 && view.model === previous, "invalid and oversized imports preserve the current model");
        const pending = view.load(new File([await fixture()], "beacon.obj"));
        view.setModel(model);
        check(!await pending && view.model === model, "superseded local reads are aborted");
    } finally { view.dispose(); div.remove(); }
    check(view.disposed && view.model.length === 0 && canvas.width === 0 && glowReleased(view), "cleanup releases buffers, observers and event subscriptions");
    const other = canvasFixture();
    const standalone = new PointCloudCanvas(other.canvas);
    standalone.setModel(proceduralCloud("sphere", 200));
    await waitFor(() => !standalone.needsFrame && localParticleScheduler.frameId === null, "idle shared scheduler");
    check(localParticleScheduler.views.has(standalone), "stationary view registered without RAF polling");
    standalone.dispose(); other.div.remove();
    check(!localParticleScheduler.views.has(standalone) && localParticleScheduler.frameId === null, "disposal unregisters the standalone scheduler");
}
const glowReleased = view => view.renderer.glow === null && view.events.signal.aborted;

async function integration() {
    const frame = document.querySelector("iframe");
    const load = path => new Promise(resolve => { frame.onload = resolve; frame.src = path; });
    const win = () => frame.contentWindow;
    const scriptExport = async source => {
        const child = win(), doc = child.document;
        const ready = new Promise(resolve => child.addEventListener("cloud-test-ready", event => resolve(event.detail), { once: true }));
        const script = doc.createElement("script");
        script.type = "module"; script.textContent = source; doc.head.append(script);
        const values = await ready; script.remove(); return values;
    };
    await load("../index.html?boot=off&cloud=preview&particles=preview");
    const { instances, localPreviewViews, boot } = await scriptExport(`
        import { pointCloudPreviewViews as instances } from "./js/local/pointCloudWindow.js";
        import { localPreviewViews } from "./js/local/windowPreview.js";
        import { boot } from "./js/main.js";
        dispatchEvent(new CustomEvent("cloud-test-ready",{detail:{instances,localPreviewViews,boot}}));
    `);
    const [a, b] = instances;
    check(instances.length === 2 && win().document.querySelectorAll(".desktop-app").length === 13, "two loopback-only labs register alongside existing development windows");
    a.entry.launcher.click(); b.entry.launcher.click();
    await waitFor(() => a.view.width && b.view.width && a.entry.preview.opacity === 1 && b.entry.preview.opacity === 1, "cloud windows reveal");
    const dots = boot.engine.particles, model = a.view.model;
    check(a.view.external && b.view.external && model !== b.view.model && model[0] !== dots[0] &&
        localPreviewViews[0].view.particles !== model, "independent desktop, 2D and 3D data and external scheduling");
    const preview = a.entry.preview;
    const left = preview.geometry.x;
    preview.moveTo(left + 14, preview.geometry.y + 8);
    preview.resizeTo(510, 360);
    await waitFor(() => !a.view.pendingSize && Math.abs(a.view.width - a.view.canvas.clientWidth) < 1, "drag and resize");
    check(preview.geometry.x >= left && a.view.model === model, "window movement and resize leave model untouched");
    const center = a.view.canvas.getBoundingClientRect();
    const local = a.view.screenToLocal(center.left + center.width / 2, center.top + center.height / 2);
    check(close(local.x, a.view.width / 2, 0.6) && close(local.y, a.view.height / 2, 0.6), "window offset is removed from local input");
    const action = name => preview.panel.querySelector(`[data-window-action="${name}"]`).click();
    a.view.configure({ motionMode: "auto" });
    action("minimize");
    await waitFor(() => !a.view.visible, "minimized");
    const angle = a.view.orientation.y;
    for (let i = 0; i < 5; i++) await tick();
    check(a.view.orientation.y === angle && !a.view.needsFrame, "minimize freezes the auto-rotation clock");
    a.entry.launcher.click();
    await waitFor(() => a.view.visible && preview.opacity === 1, "restore");
    action("maximize"); await tick();
    const width = a.view.canvas.width;
    if (!win().matchMedia("(prefers-reduced-motion: reduce)").matches) {
        for (let i = 0; i < 4; i++) await tick();
        check(a.view.layoutPaused && a.view.canvas.width === width, "camera fullscreen reuses local backing store in flight");
    }
    await waitFor(() => preview.panel.dataset.fullscreen === "full" && !a.view.layoutPaused && !a.view.pendingSize, "fullscreen");
    check(a.view.canvas.width === Math.round(a.view.width * win().devicePixelRatio) && !b.view.visible, "fullscreen makes one DPR-correct commit and pauses other clouds");
    action("maximize");
    await waitFor(() => !preview.panel.hasAttribute("data-fullscreen") && !a.view.layoutPaused && boot.camera.isIdentity && b.view.visible, "fullscreen restore");
    action("close"); await waitFor(() => !a.view.visible, "close");
    a.entry.launcher.click(); await waitFor(() => a.view.visible, "reopen");
    check(a.view.model === model && a.view.settings.motionMode === "auto", "close/reopen preserves view configuration");
    await load("../point-cloud-playground.html");
    const { view, handoff } = await scriptExport(`
        import { view,handoff } from "./js/local/pointCloudPlayground.js";
        dispatchEvent(new CustomEvent("cloud-test-ready",{detail:{view,handoff}}));
    `);
    await waitFor(() => view.width > 0 && view.intersecting && !view.dirty, "standalone frame");
    const initial = view.model;
    check(handoff.start() && handoff.view.shape.aspect === 1 && handoff.view.morphSettings.mode === "orbit", "handoff starts with the existing 2D symbol and approved Orbit");
    const overlay = handoff.view;
    await waitFor(() => handoff.phase === "morph" || !handoff.view, "handoff morph");
    await waitFor(() => !handoff.view, "handoff finishes");
    check(overlay.disposed && view.model === initial && !view.motionPaused && view.canvas.style.visibility === "", "handoff releases the temporary pool and resumes the identical 3D model");
    check(handoff.start(), "handoff repeatable");
    handoff.cancel(); check(!handoff.view && !view.motionPaused, "handoff interrupts cleanly");
    view.setModel(proceduralCloud("torus", 12000));
    view.configure({ count: 12000 });
    check(view.snapshot().points.length === 12000 && handoff.start() && handoff.shape.points.length === 8000,
        "A 12,000-point 3D source uses the existing 8,000-point 2D handoff budget");
    handoff.cancel();
}

export function benchmarkPointCloud() {
    const { canvas, div } = canvasFixture();
    div.style.width = "480px"; div.style.height = "320px";
    canvas.width = 480; canvas.height = 320;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const renderer = new PointCloudRenderer(canvas), buffer = createProjectionBuffer();
    const model = proceduralCloud("helix"), settings = { ...pointCloudSettings };
    const rotation = { ...zero }, report = [];
    const summarize = values => {
        values.sort((a, b) => a - b);
        return [values[Math.floor(values.length / 2)], values[Math.ceil(values.length * 0.95) - 1]];
    };
    for (const count of [1000, 3000, 8000]) for (const glow of [false, true]) {
        const projection = [], sort = [], render = [];
        settings.glowIntensity = glow ? pointCloudSettings.glowIntensity : 0;
        for (let i = 0; i < 92; i++) {
            rotation.x = 0.46 + Math.sin(i / 60) * 0.22; rotation.y = i / 48;
            const start = performance.now();
            const visible = projectCloud(model, rotation, settings, 480, 320, count, buffer, settings);
            const projected = performance.now();
            sortPointDepth(visible);
            const sorted = performance.now();
            renderer.draw(visible, settings, 480, 320, 1);
            ctx.getImageData(0, 0, 1, 1);
            const finished = performance.now();
            if (i >= 20) { projection.push(projected - start); sort.push(sorted - projected); render.push(finished - sorted); }
        }
        report.push({ count, glow, projection: summarize(projection), sort: summarize(sort), render: summarize(render) });
    }
    renderer.dispose(); div.remove();
    return report;
}

try {
    if (new URLSearchParams(location.search).has("benchmark")) {
        document.getElementById("result").textContent = "BENCHMARK " + JSON.stringify(benchmarkPointCloud());
    } else {
        await mathAndSources();
        await lifecycle();
        await integration();
        document.getElementById("result").textContent = `PASS (${checks.length})\n${checks.join("\n")}`;
    }
} catch (error) { document.getElementById("result").textContent = `FAIL: ${error.stack}\n${checks.join("\n")}`; }
