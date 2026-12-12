import { LocalParticleCanvas } from "./LocalParticleCanvas.js";
import { proceduralShape, sampleSilhouette } from "./ShapeSources.js";

export const localPreviewViews = [];
export const localPreviewApplications = ["Particle Lab", "Particle Study"].map((title, index) => ({
    id: `particle-preview-${index}`, title, width: 640, height: 440,
    icon: new URL("../../assets/icons/projects.svg", import.meta.url).href,
    createContent() {
        const root = document.createElement("section"); root.className = "application-ui local-particle-window";
        root.innerHTML = `<div class="particle-actions"><button class="ui-button" data-symbol="circle">Circle</button><button class="ui-button" data-symbol="diamond">Diamond</button><button class="ui-button" data-symbol="rocket">Rocket</button><button class="ui-button" data-symbol="luminance">Luminance</button><label>Morph <select class="ui-input" data-morph-mode aria-label="Morph mode"><option value="direct">Direct</option><option value="relay">Relay</option><option value="orbit">Orbit</option></select></label></div>
            <div class="particle-stage"><canvas class="local-particle-canvas" role="img" aria-label="Independent local particle study"></canvas></div>
            <div class="particle-actions"><button class="ui-button" data-effect="disperse">Disperse</button><button class="ui-button" data-effect="reform">Reform</button><button class="ui-button" data-effect="pulse">Pulse</button><label class="ui-check"><input type="checkbox" data-pointer>Pointer</label></div>`;
        return root;
    }
}));

export function prepare() {
    for (const file of ["application-ui.css", "particle-playground.css"]) {
        const href = new URL(`../../css/${file}`, import.meta.url).href;
        if ([...document.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === href)) continue;
        const link = document.createElement("link"); link.rel = "stylesheet"; link.href = href; document.head.append(link);
    }
}
export function attach(entry, app) {
    if (!localPreviewApplications.includes(app)) return;
    const root = entry.preview.panel.querySelector(".local-particle-window");
    const view = new LocalParticleCanvas(root.querySelector("canvas"), { external: true, count: 900 });
    root.querySelector("[data-morph-mode]").value = view.morphSettings.mode;
    view.setVisible(false); view.form(sampleSilhouette(app === localPreviewApplications[0] ? "rocket" : "fish"));
    root.addEventListener("click", event => {
        const name = event.target.dataset.symbol, effect = event.target.dataset.effect;
        if (name) view.morph(["circle", "diamond"].includes(name) ? proceduralShape(name) : sampleSilhouette(name));
        if (effect) view[effect]();
    });
    root.querySelector("[data-pointer]").addEventListener("change", event => view.configure({ interactive: event.target.checked }));
    root.querySelector("[data-morph-mode]").addEventListener("change", event => view.configureMorph({ mode: event.target.value }));
    localPreviewViews.push({ entry, view });
}
export function update(dt, manager) {
    for (const { entry, view } of localPreviewViews) {
        view.setVisible(entry.preview.isOpen && entry.preview.opacity > 0 && (!manager.fullscreen?.entry || manager.fullscreen.entry === entry));
        view.setLayoutPaused(Boolean(manager.fullscreen?.timeline));
        view.update(dt); view.render();
    }
}
window.addEventListener("pagehide", event => {
    if (!event.persisted) { for (const { view } of localPreviewViews) view.dispose(); localPreviewViews.length = 0; }
});
