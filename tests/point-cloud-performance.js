import { createProjectionBuffer, projectCloud, sortPointDepth } from "../js/local/PointCloudProjection.js";
import { PointCloudRenderer } from "../js/local/PointCloudRenderer.js";
import { pointCloudSettings } from "../js/local/PointCloudCanvas.js";
import { framePercentiles } from "../js/local/PointCloudFrameStats.js";
import { proceduralCloud } from "../js/local/PointCloudSources.js";

const stage = document.getElementById("benchmark-stage"), result = document.getElementById("result"), button = document.getElementById("run");
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
const width = 480, height = 320, warmup = 16, frames = 48;
const rounding = ({ median, p95 }) => [Number(median.toFixed(2)), Number(p95.toFixed(2))];

async function run() {
    button.disabled = true;
    const settings = { ...pointCloudSettings, glowIntensity: document.getElementById("glow").checked ? 0.16 : 0,
        depthSort: document.getElementById("sort").checked };
    const model = proceduralCloud("helix"), buffer = createProjectionBuffer(), rotation = { x: 0, y: 0, z: 0 };
    const dpr = Math.min(2, devicePixelRatio);
    const canvas = document.createElement("canvas");
    const canvasGPU = document.createElement("canvas");
    for (const element of [canvas, canvasGPU]) {
        element.style.cssText = "width:480px;max-width:100%;height:auto;aspect-ratio:3/2;background:#080808";
        element.width = Math.round(width * dpr); element.height = Math.round(height * dpr);
    }
    const cpu = new PointCloudRenderer(canvas);
    let gpu, device, unavailable;
    let interrupted = document.hidden;
    const visibilityChanged = () => { interrupted ||= document.hidden; };
    document.addEventListener("visibilitychange", visibilityChanged);
    const rows = [];
    try {
        result.textContent = "Initializing…";
        try {
            const { ThreePointCloudRenderer } = await import("../js/local/ThreePointCloudRenderer.js");
            gpu = new ThreePointCloudRenderer(canvasGPU);
            const gl = gpu.renderer.getContext(), debug = gl.getExtension("WEBGL_debug_renderer_info");
            device = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
            gpu.draw(model, rotation, settings, width, height, dpr);
        } catch (error) { unavailable = error.message; gpu?.dispose(); gpu = null; }
        for (const [index, count] of [1000, 3000, 8000].entries()) {
            const backends = gpu ? (index % 2 ? ["Three.js", "Canvas 2D"] : ["Canvas 2D", "Three.js"]) : ["Canvas 2D"];
            for (const backend of backends) {
                settings.count = count;
                stage.replaceChildren(backend === "Three.js" ? canvasGPU : canvas);
                const interval = [], submission = [];
                let time = await nextFrame();
                for (let i = 0; i < warmup + frames; i++) {
                    if (interrupted) throw new Error("Page hidden. Run again in the foreground.");
                    rotation.x = 0.46 + Math.sin(i / 60) * 0.22; rotation.y = i / 48;
                    const start = performance.now();
                    if (backend === "Three.js") gpu.draw(model, rotation, settings, width, height, dpr);
                    else {
                        const visible = projectCloud(model, rotation, settings, width, height, count, buffer, settings);
                        if (settings.depthSort) sortPointDepth(visible);
                        cpu.draw(visible, settings, width, height, dpr);
                    }
                    const submitted = performance.now() - start;
                    const next = await nextFrame();
                    if (i >= warmup) { interval.push(next - time); submission.push(submitted); }
                    time = next;
                }
                rows.push({ backend, count, rafMs: rounding(framePercentiles(interval)), cpuMs: rounding(framePercentiles(submission)) });
                result.textContent = rows.map(row => `${row.backend} · ${row.count} points · rAF ${row.rafMs.join(" / ")} ms · CPU ${row.cpuMs.join(" / ")} ms`).join("\n");
            }
        }
        const conditions = { device, unavailable, dpr, width, height, frames, warmup, glow: !!settings.glowIntensity, sorted: settings.depthSort, browser: navigator.userAgent };
        result.textContent += `\n\nMedian / p95. CPU is submission time. rAF measures foreground callback cadence.\n${JSON.stringify(conditions, null, 2)}`;
        window.pointCloudBenchmark = { rows, conditions };
    } catch (error) {
        result.textContent = error.message;
    } finally {
        document.removeEventListener("visibilitychange", visibilityChanged);
        gpu?.dispose(); cpu.dispose(); canvas.width = canvas.height = 0;
        stage.replaceChildren(); button.disabled = false;
    }
}
button.addEventListener("click", run);
