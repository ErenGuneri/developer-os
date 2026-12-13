import { AnimatedSurfaceCloud } from "../js/local/AnimatedSurfaceCloud.js";
import { acquireAnimatedAsset, animatedAssetStats, clearAnimatedAssetCache, creaturePresets } from "../js/local/AnimatedGLBAssets.js";
import { validateGLB } from "../js/local/GLBValidation.js";
import { PointCloudCanvas } from "../js/local/PointCloudCanvas.js";
import { proceduralCloud } from "../js/local/PointCloudSources.js";
import { ThreePointCloudRenderer } from "../js/local/ThreePointCloudRenderer.js";
import { localParticleScheduler } from "../js/local/LocalParticleScheduler.js";
import { Vector3, Scene, Bone, Skeleton, SkinnedMesh, BufferGeometry, Float32BufferAttribute,
    Uint16BufferAttribute, MeshBasicMaterial, AnimationClip, VectorKeyframeTrack } from "../vendor/three/r187/three.module.js";

const checks = [], check = (ok, label) => { if (!ok) throw Error(label); checks.push(label); };
const near = (a, b, e = 1e-7) => Math.abs(a - b) < e;
const reject = async (fn, label) => { let failed = false; try { await fn(); } catch { failed = true; } check(failed, label); };
const frame = () => new Promise(r => requestAnimationFrame(r));
const wait = async fn => { for (let i = 0; i < 300; i++) { if (fn()) return; await frame(); } throw Error("Animated fixture timed out"); };
const read = async name => (await fetch(creaturePresets[name].url)).arrayBuffer();
function glb(json) {
    const text = new TextEncoder().encode(JSON.stringify(json)), padded = Math.ceil(text.length / 4) * 4;
    const buffer = new ArrayBuffer(28 + padded), view = new DataView(buffer);
    [0x46546c67, 2, buffer.byteLength, padded, 0x4e4f534a].forEach((n, i) => view.setUint32(i * 4, n, true));
    new Uint8Array(buffer, 20, padded).fill(32); new Uint8Array(buffer, 20, text.length).set(text);
    view.setUint32(20 + padded, 0, true); view.setUint32(24 + padded, 0x004e4942, true); return buffer;
}
function verifySurface(source, count) {
    const vertex = new Vector3(), expected = new Vector3(); let error = 0;
    for (let i = 0; i < count; i++) {
        const id = Math.floor(i * source.model.length / count), sample = source.samples[id], p = source.model[id]; expected.set(0, 0, 0);
        for (let j = 0; j < 3; j++) expected.addScaledVector(sample.mesh.getVertexPosition(sample.indices[j], vertex).applyMatrix4(sample.mesh.matrixWorld), sample.barycentric[j]);
        expected.sub(source.center).multiplyScalar(source.scale);
        error = Math.max(error, expected.distanceTo(new Vector3(p.x, p.y, p.z)));
    }
    return error;
}
function synthetic() {
    const scene = new Scene(), geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geometry.setAttribute("skinIndex", new Uint16BufferAttribute([0,0,0,0, 1,0,0,0, 0,0,0,0], 4));
    geometry.setAttribute("skinWeight", new Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4)); geometry.computeVertexNormals();
    const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial()); mesh.name = "FixtureMesh";
    const root = new Bone(), tip = new Bone(); root.name = "FixtureRoot"; tip.name = "FixtureTip"; root.add(tip); mesh.add(root); scene.add(mesh);
    mesh.position.set(2, 3, -1); mesh.scale.set(2, 1, 0.7); scene.updateMatrixWorld(true); mesh.bind(new Skeleton([root, tip]));
    const clip = new AnimationClip("Bend", 1, [new VectorKeyframeTrack("FixtureTip.position", [0, 1], [0,0,0, 0,0,1]),
        new VectorKeyframeTrack("FixtureRoot.position", [0, 1], [0,0,0, 2,0,0])]);
    return { scene, clips: [clip], metadata: {}, release() { geometry.dispose(); mesh.material.dispose(); } };
}
async function sourceChecks() {
    const fixture = new AnimatedSurfaceCloud(synthetic(), { count: 100, seed: 14 });
    try {
        fixture.configure({ lockRoot: false }); fixture.seek(0.5);
        check(verifySurface(fixture, 100) < 1e-8, "exact triangle tracking handles unequal skin weights, nested bones and nonuniform mesh transforms");
        check(fixture.model.some(p => Math.abs(p.normal[0]) > 0.1 || Math.abs(p.normal[1]) > 0.1), "geometric normals follow the deformed triangle");
        const center = fixture.center.clone(), scale = fixture.scale;
        fixture.configure({ lockRoot: true }); fixture.seek(1);
        check(fixture.drifts.get("Bend").length > 0 && fixture.center.equals(center) && fixture.scale === scale, "net root travel is removed without changing fixed framing");
    } finally { fixture.dispose(); }
    for (const key of ["lumiraptor", "skywhale"]) {
        const data = await read(key), json = validateGLB(data);
        check(!json.images?.length && json.skins.length > 0, `${key} actual GLB is self-contained and skinned`);
        const source = new AnimatedSurfaceCloud(await acquireAnimatedAsset(creaturePresets[key].url), { clip: creaturePresets[key].clip });
        try {
            check(source.clips.length === (key === "lumiraptor" ? 8 : 1) && near(source.duration, key === "lumiraptor" ? 2 : 13 / 3, 1e-6), `${key} discovers actual clips and intended default duration`);
            const model = source.model, ids = model.map(p => p), bindings = source.samples, center = source.center.clone(), scale = source.scale;
            const positions = model.map(p => [p.x, p.y, p.z]);
            for (const count of [1000, 3000, 8000]) {
                let maxRadius = 0;
                for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
                    source.seek(source.duration * fraction, count);
                    check(verifySurface(source, count) < 1e-7, `${key} ${count} particles stay on the animated mesh at ${fraction}`);
                    for (let i = 0; i < count; i++) { const p = model[Math.floor(i * model.length / count)]; maxRadius = Math.max(maxRadius, Math.hypot(p.x, p.y, p.z)); }
                }
                check(maxRadius < 1.1, `${key} ${count} fixed asset framing contains sampled poses`);
            }
            source.seek(source.duration * 0.33, 8000);
            check(model === source.model && source.samples === bindings && model.every((p, i) => p === ids[i] && p.id === i), `${key} keeps particle objects and barycentric bindings for the entire cycle`);
            check(model.some((p, i) => Math.hypot(p.x - positions[i][0], p.y - positions[i][1], p.z - positions[i][2]) > 0.01), `${key} actual animation deforms the surface`);
            check(source.center.equals(center) && source.scale === scale, `${key} never renormalizes per frame`);
            check(model.every(p => near(Math.hypot(...p.normal), 1, 1e-5)), `${key} normals remain unit length`);
            source.configure({ playing: false }); const time = source.time; source.update(0.05);
            check(source.time === time, `${key} pause holds the exact pose`);
            source.configure({ playing: true, loop: true, speed: 2 }); source.seek(source.duration - 0.02); source.update(0.03);
            check(near(source.time, 0.04), `${key} looping preserves remainder at configured speed`);
            source.configure({ loop: false }); source.seek(source.duration - 0.02); source.update(0.03);
            check(source.time === source.duration && !source.moving, `${key} nonloop playback stops at the final pose`);
            source.configure({ frequency: 15, loop: true, speed: 1, playing: true }); source.seek(0); source.update(0.03);
            check(source.time === 0, `${key} low-frequency playback avoids unnecessary deformation`);
            source.update(0.04); check(near(source.time, 0.07), `${key} low-frequency playback keeps elapsed animation time`);
            source.configure({ frequency: 0 }); source.update(0.05); check(!source.moving && near(source.time, 0.07), `${key} static pose fallback suspends animation work`);
            source.seek(source.duration * 0.5); check(near(source.time, source.duration * 0.5), `${key} static pose can still be scrubbed`);
            if (key === "lumiraptor") {
                check(new Set(bindings.map(b => b.materialName)).size === 2 && model.some(p => p.accent), "Lumiraptor retains both original material primitives");
                const sampleIds = source.samples;
                source.setAppearance({ materialAccent: true, accentBrightness: 1.4, accentGlow: 1.6 });
                check(model.every(p => p.brightness === (p.accent ? 1.4 : 1)), "material brightness targets only organ samples");
                source.setAppearance({ materialAccent: false });
                check(!model.some(p => p.accent) && source.samples === sampleIds, "material accent toggle does not resample the surface");
                source.selectClip("LumiIdle"); source.seek(0.5);
                check(source.clipName === "LumiIdle" && source.samples === bindings && verifySurface(source, 8000) < 1e-7, "clip changes preserve particle attachment");
            }
            await reject(() => source.configure({ speed: NaN }), "invalid playback speed is rejected");
        } finally { source.dispose(); }
        check(source.disposed && !source.model.length && !source.meshes.length, `${key} disposal releases model, mixer bindings and vertex caches`);
    }
}
async function invalidChecks() {
    const data = await read("lumiraptor"), json = validateGLB(data);
    await reject(() => validateGLB(data.slice(0, 20)), "truncated GLB is rejected before parsing");
    await reject(() => validateGLB(new ArrayBuffer(17 * 1024 * 1024)), "oversized GLB is rejected");
    const minimal = { asset: { version: "2.0" }, buffers: [{ byteLength: 0 }], nodes: [{}], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ type: "VEC3", count: 3 }] };
    check(validateGLB(glb(minimal)).asset.version === "2.0", "bounded self-contained validation fixture is accepted");
    for (const [label, patch] of [["external buffers", { buffers: [{ byteLength: 0, uri: "https://invalid.example/model.bin" }] }],
        ["textures", { images: [{ uri: "https://invalid.example/a.png" }] }], ["compressed extensions", { extensionsUsed: ["KHR_draco_mesh_compression"] }],
        ["cyclic skeleton hierarchy", { nodes: [{ children: [0] }] }], ["oversized accessor", { accessors: [{ type: "VEC3", count: 1e9 }] }]]) {
        await reject(() => validateGLB(glb({ ...minimal, ...patch })), `${label} rejected without network requests`);
    }
    await reject(() => acquireAnimatedAsset("https://invalid.example/model.glb"), "arbitrary GLB URLs cannot be requested");
    check(json.animations.some(c => c.name === "LumiWalk"), "original GLB clip registry is preserved");
}
async function viewChecks() {
    const stage = document.createElement("div"); stage.style.cssText = "position:fixed;left:0;top:40px;width:480px;height:320px";
    const canvas = document.createElement("canvas"); canvas.className = "point-cloud-canvas"; stage.append(canvas); document.body.append(stage);
    const view = new PointCloudCanvas(canvas, { external: true, rendererMode: "canvas" });
    view.motion = { matches: false };
    try {
        check(!localParticleScheduler.views.has(view), "workspace-driven animated views add no independent RAF");
        await view.loadGLB(creaturePresets.lumiraptor.url, { clip: "LumiWalk" });
        view.intersecting = true; view.resize(480, 320);
        const source = view.animated, model = view.model; view.update(0.05);
        check(source.time > 0 && view.needsFrame, "shared update advances skeletal animation in Canvas fallback");
        view.drag = { id: -1, x: 0, y: 0 }; const dragTime = source.time; view.update(0.05); view.drag = null;
        check(source.time > dragTime, "skeletal playback continues during manual rotation drag");
        const time = source.time;
        view.setVisible(false); view.update(0.05);
        check(source.time === time && !view.needsFrame, "hidden minimized or closed presentation pauses animation");
        view.setVisible(true); view.update(0.02);
        check(near(source.time, time + 0.02), "restore resumes from retained time without hidden wall time");
        view.intersecting = false; const offscreenTime = source.time; view.update(0.05);
        check(source.time === offscreenTime, "offscreen views stop deformation"); view.intersecting = true;
        const motion = view.motion; view.motion = { matches: true }; view.dirty = false; view.update(0.05);
        check(source.time === offscreenTime && !view.needsFrame, "reduced motion holds current pose and lets the scheduler idle");
        view.seekAnimation(0.75); check(source.time === 0.75 && view.dirty, "explicit scrubbing works under reduced motion"); view.motion = motion;
        const parses = animatedAssetStats.parses;
        const other = await acquireAnimatedAsset(creaturePresets.lumiraptor.url);
        check(animatedAssetStats.parses === parses && other.scene !== source.scene, "cached GLB parsing supplies independent skeleton clones"); other.release();
        const stale = view.loadGLB(creaturePresets.skywhale.url); view.setModel(proceduralCloud("torus", 100));
        check(!await stale && !view.animated && !view.model.dynamic && view.model !== model, "a stale GLB request cannot overwrite a newer static selection");
        check(Object.isFrozen(view.model) && Object.isFrozen(view.model[0]), "static model path remains immutable");
        const staticModel = view.model;
        await reject(() => view.loadGLB(new File(["invalid"], "invalid.glb")), "invalid local GLB fails gracefully");
        check(view.model === staticModel, "failed GLB keeps the last valid model");
        const file = new File([await read("skywhale")], "Skywhale.glb");
        check(await view.load(file) && view.animated.clips.length === 1, "local GLB file selection shares the validated loading path");
        const late = view.loadGLB(creaturePresets.lumiraptor.url); view.dispose();
        check(!await late && !view.animated && !view.canvas.width, "disposal cancels pending GLB activation and releases backing resources");
    } finally { view.dispose(); stage.remove(); }
}
async function gpuChecks() {
    const element = document.createElement("canvas");
    if (!element.getContext("webgl2")) { check(true, "WebGL unavailable: animated Canvas lifecycle and surface checks still run"); return; }
    // Release the probe; use a separate canvas so the renderer owns its context.
    element.getContext("webgl2").getExtension("WEBGL_lose_context")?.loseContext();
    const source = new AnimatedSurfaceCloud(await acquireAnimatedAsset(creaturePresets.lumiraptor.url), { count: 1000 });
    const gpu = new ThreePointCloudRenderer(document.createElement("canvas"));
    const { pointCloudSettings } = await import("../js/local/PointCloudCanvas.js");
    const settings = { ...pointCloudSettings, count: 1000 }, rotation = { x: 0.2, y: -0.5, z: 0 };
    try {
        gpu.draw(source.model, rotation, settings, 480, 320, 1);
        const geometry = gpu.points.geometry, positions = geometry.attributes.position, normals = geometry.attributes.sourceNormal,
            appearance = geometry.attributes.appearance, material = gpu.material, points = gpu.points, index = geometry.index;
        const version = appearance.version, indexVersion = index.version, positionVersion = positions.version;
        source.seek(0.7); gpu.draw(source.model, rotation, settings, 480, 320, 1);
        check(gpu.points === points && gpu.material === material && gpu.points.geometry === geometry && geometry.attributes.position === positions && geometry.attributes.sourceNormal === normals, "animation reuses Points, geometry, materials and dynamic GPU attributes");
        check(positions.version > positionVersion && appearance.version === version, "playback updates position and normal buffers without reuploading appearance");
        check(index === geometry.index && index.version > indexVersion && gpu.sortValid, "animated geometry invalidates depth order even at a fixed camera pose");
        check(Array.from(index.array).every((id, i, ids) => !i || gpu.depths[ids[i - 1]] <= gpu.depths[id] + 1e-7), "animated depth indices match current deformed positions");
        source.setAppearance({ materialAccent: false }); gpu.draw(source.model, rotation, settings, 480, 320, 1);
        check(geometry.attributes.appearance === appearance && appearance.version > version && !Array.from(appearance.array).filter((_, i) => i % 4 === 1).some(Boolean), "material accents update existing appearance buffers in place");
        gpu.drawMesh(source, rotation, settings, 480, 320, 1);
        check(!source.scene.parent && verifySurface(source, 1000) < 1e-7 && gpu.drawCalls > 0, "original mesh inspection renders the same pose without contaminating model coordinates");
        gpu.draw(source.model, rotation, settings, 480, 320, 1);
        check(gpu.points.geometry === geometry && gpu.drawCalls === 1, "returning from original mesh preserves the point cloud GPU pool");
    } finally { source.dispose(); gpu.dispose(); }
}
async function integrationChecks() {
    const iframe = document.createElement("iframe"); iframe.style.cssText = "position:fixed;left:0;top:30px;width:1200px;height:800px"; document.body.append(iframe);
    const navigate = url => new Promise(resolve => { iframe.onload = resolve; iframe.src = url; });
    try {
        await navigate("../index.html?boot=off&cloud=preview");
        const doc = iframe.contentDocument;
        await wait(() => doc.querySelector('[aria-controls="app-cloud-preview-0"]'));
        doc.querySelector('[aria-controls="app-cloud-preview-0"]').click();
        const { pointCloudPreviewViews } = await iframe.contentWindow.eval(`import(${JSON.stringify(new URL("../js/local/pointCloudWindow.js", import.meta.url).href)})`);
        const { view, entry } = pointCloudPreviewViews[0];
        await view.loadGLB(creaturePresets.lumiraptor.url, { clip: "LumiWalk" });
        await wait(() => entry.preview.opacity === 1 && (view.animated.time > 0 || view.motion.matches));
        check(!view.motion.matches || view.animated.time === 0, "real reduced-motion window holds its initial skeletal pose");
        const source = view.animated, model = view.model;
        entry.preview.panel.querySelector('[data-window-action="minimize"]').click();
        await frame(); await frame(); const time = source.time;
        for (let i = 0; i < 20; i++) await frame();
        check(source.time === time && !view.canDraw, "real minimized ParticleWindow stops the skeletal clock");
        entry.launcher.click(); await wait(() => view.canDraw && (source.time !== time || view.motion.matches));
        check(view.animated === source && view.model === model, "real window restore resumes the same animated pool");
        const backing = view.gpu?.canvas;
        entry.preview.panel.querySelector('[data-window-action="maximize"]').click();
        await wait(() => entry.preview.panel.dataset.fullscreen === "full");
        check(view.model === model && (!backing || view.gpu?.canvas === backing), "animated fullscreen retains model and GPU canvas");
        entry.preview.panel.querySelector('[data-window-action="maximize"]').click();
        await wait(() => !entry.preview.panel.dataset.fullscreen);
        entry.preview.panel.querySelector('[data-window-action="close"]').click();
        await wait(() => !view.visible && !view.gpu);
        const closedTime = source.time; for (let i = 0; i < 10; i++) await frame();
        check(source.time === closedTime, "closed animated windows stop work and release GPU resources");
        entry.launcher.click(); await wait(() => view.canDraw && (source.time !== closedTime || view.motion.matches));
        check(view.model === model, "reopening retains animation state without parsing again");
        await wait(() => view.gpu || view.backendError);
        if (view.gpu) {
            view.gpu.renderer.forceContextLoss();
            await wait(() => view.backendError && view.activeRenderer === "canvas");
            check(view.model === model && view.animated === source, "animated context loss falls back to Canvas with the same surface bindings");
        }
        await navigate("../point-cloud-playground.html");
        const ui = iframe.contentDocument;
        await wait(() => ui.querySelector('[name="radius"]'));
        const lab = await iframe.contentWindow.eval(`import(${JSON.stringify(new URL("../js/local/pointCloudPlayground.js", import.meta.url).href)})`);
        ui.querySelector('[data-creature="lumiraptor"]').click(); await wait(() => lab.view.animated?.clipName === "LumiWalk");
        check(ui.getElementById("animated-clip").options.length === 8 && !ui.getElementById("animated-controls").disabled, "playground populates actual Lumiraptor clips and enables animation controls");
        const radius = ui.querySelector('[name="radius"]'); radius.value = "1.35"; radius.dispatchEvent(new Event("input", { bubbles: true }));
        ui.querySelector('[data-creature="skywhale"]').click(); await wait(() => lab.view.animated?.clips.length === 1);
        check(lab.view.settings.radius === 0.9 && ui.getElementById("animated-clip").options.length === 1, "Skywhale selects its independent provisional visual preset");
        ui.querySelector('[data-creature="lumiraptor"]').click(); await wait(() => lab.view.animated?.clipName === "LumiWalk");
        check(lab.view.settings.radius === 1.35, "switching creatures restores independent visual session edits");
        ui.getElementById("animated-play").click();
        check(!lab.view.animated.playing, "playground Play/Pause controls the mixer clock");
        const timeline = ui.getElementById("animated-time"); timeline.value = "0.7"; timeline.dispatchEvent(new Event("input", { bubbles: true }));
        check(near(lab.view.animated.time, 0.7), "playground timeline scrubs the actual animated surface");
        ui.getElementById("animated-restart").click(); check(lab.view.animated.time === 0, "playground Restart returns to the clip start");
        const object = ui.getElementById("cloud-object"); object.value = "torus"; object.dispatchEvent(new Event("change"));
        check(!lab.view.animated && !lab.view.model.dynamic && ui.getElementById("animated-controls").disabled, "procedural selection leaves animation cleanly and preserves the original controls");
    } finally { iframe.remove(); }
}
try {
    await invalidChecks(); await sourceChecks(); await viewChecks(); await gpuChecks(); await integrationChecks();
    clearAnimatedAssetCache();
    document.getElementById("result").textContent = `PASS (${checks.length})\n${checks.join("\n")}`;
} catch (e) { document.getElementById("result").textContent = `FAIL: ${e.stack}\nPassed: ${checks.join("\n")}`; }
