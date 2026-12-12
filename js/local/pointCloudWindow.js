import { PointCloudCanvas } from "./PointCloudCanvas.js";
import { proceduralCloud } from "./PointCloudSources.js";

const instances = [];
export const pointCloudPreviewApplications = ["Point Cloud Lab", "Point Cloud Study"].map((title, index) => ({
    id: `cloud-preview-${index}`, title, width: 650, height: 440,
    icon: new URL("../../assets/icons/projects.svg", import.meta.url).href,
    createContent() {
        const root = document.createElement("section");
        root.className = "application-ui point-cloud-window";
        root.innerHTML = `<div class="cloud-actions"><label>Object <select class="ui-input" data-object><option value="torus">Torus</option><option value="sphere">Sphere</option><option value="cube">Cube</option><option value="cylinder">Cylinder</option><option value="helix">Helix Beacon</option></select></label>
            <label>Projection <select class="ui-input" data-projection><option value="perspective">Perspective</option><option value="orthographic">Orthographic</option></select></label>
            <label class="ui-check"><input type="checkbox" data-auto> Auto-rotate</label><button type="button" class="ui-button" data-reset>Reset View</button></div>
            <div class="cloud-stage"><canvas class="point-cloud-canvas" role="img" aria-label="Interactive 3D particle model"></canvas></div><p class="cloud-stat"></p>`;
        root.querySelector("[data-object]").value = index ? "helix" : "torus";
        return root;
    }
}));

export function prepare() {
    for (const file of ["application-ui.css", "point-cloud.css"]) {
        const href = new URL(`../../css/${file}`, import.meta.url).href;
        if ([...document.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === href)) continue;
        const link = document.createElement("link");
        link.rel = "stylesheet"; link.href = href; document.head.append(link);
    }
}

export function attach(entry, app) {
    if (!pointCloudPreviewApplications.includes(app)) return;
    const root = entry.preview.panel.querySelector(".point-cloud-window");
    const events = new AbortController(), options = { signal: events.signal };
    const status = root.querySelector(".cloud-stat");
    const view = new PointCloudCanvas(root.querySelector("canvas"), { external: true, count: 1800,
        onRender(count, cloud) {
            const text = `${count.toLocaleString()} ${cloud.gpu ? "submitted · Three.js" : "visible · Canvas 2D"}`;
            if (status.textContent !== text) status.textContent = text;
        } });
    const object = root.querySelector("[data-object]");
    view.setVisible(false);
    const setObject = () => view.setModel(proceduralCloud(object.value));
    setObject();
    object.addEventListener("change", setObject, options);
    root.querySelector("[data-projection]").addEventListener("change", event => view.configure({ projection: event.target.value }), options);
    root.querySelector("[data-auto]").addEventListener("change", event => view.configure({ motionMode: event.target.checked ? "auto" : "manual" }), options);
    root.querySelector("[data-reset]").addEventListener("click", () => view.resetView(), options);
    instances.push({ entry, view, events });
}

export function update(dt, manager) {
    const fullscreen = manager.fullscreen, transition = Boolean(fullscreen?.timeline);
    for (const { entry, view } of instances) {
        const shown = entry.preview.opacity > 0;
        const canPresent = !fullscreen?.entry || fullscreen.entry === entry;
        view.setVisible(entry.preview.isOpen && shown && canPresent, shown && (canPresent || transition));
        view.setLayoutPaused(transition);
        view.update(dt);
        view.render();
    }
}

window.addEventListener("pagehide", event => {
    if (!event.persisted) {
        for (const { view, events } of instances) { events.abort(); view.dispose(); }
        instances.length = 0;
    }
});

export { instances as pointCloudPreviewViews };
