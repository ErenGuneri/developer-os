import { AnimatedSurfaceCloud } from "../js/local/AnimatedSurfaceCloud.js";
import { acquireAnimatedAsset, creaturePresets, clearAnimatedAssetCache } from "../js/local/AnimatedGLBAssets.js";
import { PointCloudRenderer } from "../js/local/PointCloudRenderer.js";
import { pointCloudSettings } from "../js/local/PointCloudCanvas.js";
import { createProjectionBuffer, projectCloud, sortPointDepth } from "../js/local/PointCloudProjection.js";
import { framePercentiles } from "../js/local/PointCloudFrameStats.js";

const next = () => new Promise(r => requestAnimationFrame(r));
const summary = samples => Object.fromEntries(Object.entries(framePercentiles(samples)).map(([k,v]) => [k, Number(v.toFixed(3))]));
export async function runAnimatedBenchmark({ counts = [1000, 3000, 8000], backends = ["three", "canvas"], frames = 48, warmup = 16 } = {}) {
    const rows = [], width = 480, height = 320, dpr = Math.min(devicePixelRatio, 2), rotation = { x: 0.08, y: -0.65, z: 0 };
    const canvas = document.createElement("canvas"), gpuCanvas = document.createElement("canvas");
    canvas.width = width * dpr; canvas.height = height * dpr;
    const cpu = new PointCloudRenderer(canvas), projection = createProjectionBuffer();
    let gpu, device, interrupted = document.hidden;
    const changed = () => { interrupted ||= document.hidden; };
    document.addEventListener("visibilitychange", changed);
    try {
        const { ThreePointCloudRenderer } = await import("../js/local/ThreePointCloudRenderer.js");
        try {
            gpu = new ThreePointCloudRenderer(gpuCanvas);
            const gl = gpu.renderer.getContext(), debug = gl.getExtension("WEBGL_debug_renderer_info");
            device = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
        } catch (e) { device = e.message; }
        for (const key of ["lumiraptor", "skywhale"]) {
            const source = new AnimatedSurfaceCloud(await acquireAnimatedAsset(creaturePresets[key].url), { clip: creaturePresets[key].clip });
            source.setAppearance(creaturePresets[key].material);
            try {
                for (const count of counts) for (const backend of backends) {
                    if (backend === "three" && !gpu) continue;
                    const settings = { ...pointCloudSettings, ...creaturePresets[key].appearance, count };
                    document.getElementById("stage").replaceChildren(backend === "three" ? gpuCanvas : canvas);
                    const deform = [], render = [], buffer = [], intervals = [];
                    let time = await next();
                    for (let i = 0; i < warmup + frames; i++) {
                        if (interrupted) throw Error("Page hidden; rerun in the foreground.");
                        const t = source.duration * (i % frames) / frames, start = performance.now();
                        source.seek(t, count); const deformed = performance.now();
                        if (backend === "three") gpu.draw(source.model, rotation, settings, width, height, dpr);
                        else {
                            const visible = projectCloud(source.model, rotation, settings, width, height, count, projection, settings);
                            sortPointDepth(visible); cpu.draw(visible, settings, width, height, dpr);
                        }
                        const end = performance.now(), stamp = await next();
                        if (i >= warmup) { deform.push(deformed - start); render.push(end - deformed); buffer.push(backend === "three" ? gpu.bufferUpdateMs : 0); intervals.push(stamp - time); }
                        time = stamp;
                    }
                    rows.push({ model: key, clip: source.clipName, points: count, backend, deformationMs: summary(deform), renderSubmissionMs: summary(render),
                        bufferStagingMs: summary(buffer), rafMs: summary(intervals) });
                    document.getElementById("result").textContent = JSON.stringify(rows, null, 2);
                }
            } finally { source.dispose(); }
        }
        return { rows, conditions: { width, height, dpr, warmup, frames, device, browser: navigator.userAgent,
            normals: "deformed triangle", sorted: true, glow: "creature preset", cpuTiming: "deformation and render submission; GPU copy/execution not fenced" } };
    } finally {
        document.removeEventListener("visibilitychange", changed); gpu?.dispose(); cpu.dispose();
        canvas.width = canvas.height = 0; document.getElementById("stage").replaceChildren(); clearAnimatedAssetCache();
    }
}
document.getElementById("run").addEventListener("click", async e => {
    e.target.disabled = true;
    try { window.animatedBenchmark = await runAnimatedBenchmark(); document.getElementById("result").textContent = JSON.stringify(window.animatedBenchmark, null, 2); }
    catch (error) { document.getElementById("result").textContent = error.message; }
    finally { e.target.disabled = false; }
});
