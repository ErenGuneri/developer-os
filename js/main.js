import { applications } from "./desktop/applications.js";
import { createWorkspace } from "./workspace.js";
import { ParticleWindow } from "./windows/ParticleWindow.js";
import { createWindowElement } from "./windows/createWindowElement.js";
import { LauncherOutlines } from "./desktop/LauncherOutlines.js";
import { ConnectionLines } from "./desktop/ConnectionLines.js";
import { FullscreenController } from "./windows/FullscreenController.js";
import { BootSequence } from "./desktop/BootSequence.js";

const layout = {
    launcherGap: 12,
    cascadeStep: 24,
    cascadeSlots: 4,
    minCascadeWidth: 540
};

const canvas = document.getElementById("dot-matrix");
const launcher = document.getElementById("desktop-launcher");
const appGrid = document.getElementById("desktop-apps");
const windowContainer = document.getElementById("desktop-windows");
const status = document.getElementById("desktop-status");
const branding = document.querySelector(".desktop-branding");
const options = new URLSearchParams(window.location.search);
// Compare with ?layout=grid; the HTML data-layout attribute sets the default.
const requestedLayout = options.get("layout");
if (["vertical", "grid"].includes(requestedLayout)) launcher.dataset.layout = requestedLayout;
const localPreview = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
    && options.get("ui") === "preview";
const uiPreview = localPreview ? await import("./ui/windowPreview.js") : null;
uiPreview?.prepareWindowPreview();
const particlePreview = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) && options.get("particles") === "preview"
    ? await import("./local/windowPreview.js") : null;
particlePreview?.prepare();
const cloudPreview = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) && options.get("cloud") === "preview"
    ? await import("./local/pointCloudWindow.js") : null;
cloudPreview?.prepare();
let outlines;
let connections;
const applicationUpdates = [];
export let boot;

function getDesktopWorkspace(engine) {
    const rect = launcher.getBoundingClientRect();
    const origin = canvas.getBoundingClientRect();
    const stacked = getComputedStyle(launcher).getPropertyValue("--launcher-layout").trim() === "top";
    const x = stacked ? 0 : Math.min(engine.width, rect.right - origin.left + layout.launcherGap);
    const y = stacked ? Math.min(engine.height, rect.bottom - origin.top + layout.launcherGap) : 0;
    return { x, y, width: engine.width - x, height: engine.height - y };
}

function getApplicationArea(index, workspace) {
    const inset = workspace.width < layout.minCascadeWidth ? 0 : (index % layout.cascadeSlots) * layout.cascadeStep;
    return {
        x: workspace.x + inset,
        y: workspace.y + inset,
        width: workspace.width - inset,
        height: workspace.height - inset
    };
}

const { engine, windows, camera, start, setPointerEnabled } = createWorkspace(canvas, {
    status,
    getWorkspace: getDesktopWorkspace,
    getWindowArea: getApplicationArea,
    preserveOnResize: true,
    launcherToggle: true,
    onResize: () => { boot?.resize(); status.textContent = ""; },
    onReady: () => boot.start(),
    onUpdate: (deltaTime) => {
        boot.update(deltaTime);
        outlines.update(deltaTime);
        connections.update(deltaTime);
        connections.render();
        particlePreview?.update(deltaTime, windows);
        cloudPreview?.update(deltaTime, windows);
        if (!document.hidden) {
            for (const { entry, content, update } of applicationUpdates) {
                if (entry.preview.isOpen && !entry.preview.panel.inert) update(content, deltaTime);
            }
        }
    }
});
outlines = new LauncherOutlines(engine, launcher, windows.shapeLayers);
connections = new ConnectionLines(document.getElementById("desktop-connections"), engine, launcher, windows);
windows.beforeWindowParticles = (id, count) => outlines.yieldForWindow(id, count);
connections.setStyle(options.get("connections"));
connections.setRenderMode(options.get("connectionRender"));
new FullscreenController({ engine, camera, manager: windows, launcher,
    branding: document.querySelector(".desktop-branding"), connections, outlines, setPointerEnabled });

const launcherApps = [...applications, ...(uiPreview ? [uiPreview.uiPreviewApplication] : []),
    ...(particlePreview?.localPreviewApplications ?? []), ...(cloudPreview?.pointCloudPreviewApplications ?? [])];
for (const app of launcherApps) {
    const id = `app-${app.id}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "desktop-app";
    button.setAttribute("aria-controls", id);

    const tile = document.createElement("span");
    tile.className = "desktop-app-icon";
    const icon = document.createElement("img");
    icon.src = app.icon;
    icon.alt = "";
    tile.append(icon);
    const label = document.createElement("span");
    label.className = "desktop-app-label";
    label.textContent = app.title;
    const anchor = document.createElement("span");
    anchor.className = "desktop-app-anchor";
    anchor.setAttribute("aria-hidden", "true");
    button.append(tile, label, anchor);
    appGrid.append(button);

    const content = app.createContent();
    const panel = createWindowElement(windowContainer, { id, title: app.title, content });
    if (app === uiPreview?.uiPreviewApplication) uiPreview.enableWindowPreview(panel);
    const entry = windows.register(new ParticleWindow(engine, panel, { workspaceResize: true }), {
        launcher: button,
        label: app.title,
        size: { width: app.width, height: app.height, exactHeight: app.exactOpeningHeight }
    });
    if (app.updateContent) applicationUpdates.push({ entry, content, update: app.updateContent });
    outlines.register(button, `launcher-${app.id}`);
    connections.register(entry, anchor);
    particlePreview?.attach(entry, app);
    cloudPreview?.attach(entry, app);
}

windows.setRecruitment("settled");

const bootOption = options.get("boot");
boot = new BootSequence({ engine, camera, launcher, branding, windowContainer, status,
    skipButton: document.getElementById("boot-skip"), outlines, connections, setPointerEnabled,
    enabled: bootOption !== "off", preview: bootOption === "preview" });
start();
