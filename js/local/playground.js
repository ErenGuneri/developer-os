import { LocalParticleCanvas, localParticleSettings } from "./LocalParticleCanvas.js";
import { proceduralShape, sampleSilhouette } from "./ShapeSources.js";
import { bindMorphControls } from "./morphControls.js";

export const primary = new LocalParticleCanvas(document.getElementById("local-primary"));
export const secondary = new LocalParticleCanvas(document.getElementById("local-secondary"), { count: 600, density: 1 });
secondary.configureMorph({ mode: "direct" });
const morphControls = bindMorphControls(primary, document.getElementById("morph-settings"));
primary.form(proceduralShape("circle")); secondary.form(sampleSilhouette("fish"));
const status = document.getElementById("local-status"), form = document.getElementById("local-settings");
const report = name => { status.textContent = `${name} · ${primary.particles.filter(p => p.active).length} visible / ${primary.settings.count} budget`; };
document.getElementById("shape-controls").addEventListener("click", event => {
    const name = event.target.dataset.shape; if (!name) return;
    primary.morph(["circle", "diamond", "hexagon"].includes(name) ? proceduralShape(name) : sampleSilhouette(name)); report(name);
});
for (const input of form.querySelectorAll("[data-setting]")) {
    const sync = () => { input.closest("label").querySelector("output").value = input.value; };
    sync(); input.addEventListener("input", () => { primary.configure({ [input.dataset.setting]: Number(input.value) }); sync(); report("Visual tuning"); });
}
document.getElementById("local-accent").addEventListener("input", event => primary.setAccent(event.target.value));
document.getElementById("local-background").addEventListener("change", event => primary.configure({ background: event.target.value === "dark" ? "#080808" : null }));
document.getElementById("local-pointer").addEventListener("change", event => primary.configure({ interactive: event.target.checked }));
document.getElementById("local-grid").addEventListener("change", event => primary.configure({ grid: event.target.checked }));
document.getElementById("disperse").addEventListener("click", () => primary.disperse());
document.getElementById("reform").addEventListener("click", () => primary.reform());
document.getElementById("pulse").addEventListener("click", () => primary.pulse());
let alternate = false;
document.getElementById("secondary-morph").addEventListener("click", () => secondary.morph(sampleSilhouette((alternate = !alternate) ? "tree" : "fish")));
let file;
async function loadFile() {
    if (!file) return;
    try { if (await primary.load(file, { mode: document.getElementById("sample-mode").value, samples: Math.max(5000, primary.settings.count * 2) })) report(file.name); }
    catch (error) { if (error.name !== "AbortError") status.textContent = `Image not loaded: ${error.message}`; }
}
document.getElementById("local-file").addEventListener("change", event => { file = event.target.files[0]; event.target.value = ""; loadFile(); });
document.getElementById("sample-mode").addEventListener("change", loadFile);
form.addEventListener("reset", () => {
    primary.reset(); file = null;
    morphControls.reset();
    document.getElementById("sample-mode").value = "silhouette";
    for (const input of form.querySelectorAll("[data-setting]")) {
        input.value = localParticleSettings[input.dataset.setting]; input.closest("label").querySelector("output").value = input.value;
    }
    report("Defaults restored");
});
window.addEventListener("pagehide", event => { if (!event.persisted) { primary.dispose(); secondary.dispose(); } });
