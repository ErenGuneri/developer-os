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
// Compare with ?layout=grid; the HTML data-layout attribute sets the default.
const requestedLayout = new URLSearchParams(window.location.search).get("layout");
if (["vertical", "grid"].includes(requestedLayout)) launcher.dataset.layout = requestedLayout;
let outlines;
let connections;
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
    onResize: () => { boot?.resize(); status.textContent = ""; },
    onReady: () => boot.start(),
    onUpdate: (deltaTime) => {
        boot.update(deltaTime);
        outlines.update(deltaTime);
        connections.update(deltaTime);
        connections.render();
    }
});
outlines = new LauncherOutlines(engine, launcher, windows.shapeLayers);
connections = new ConnectionLines(document.getElementById("desktop-connections"), engine, launcher, windows);
connections.setStyle(new URLSearchParams(window.location.search).get("connections"));
connections.setRenderMode(new URLSearchParams(window.location.search).get("connectionRender"));
new FullscreenController({ engine, camera, manager: windows, launcher,
    branding: document.querySelector(".desktop-branding"), connections, outlines, setPointerEnabled });

for (const app of applications) {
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

    const panel = createWindowElement(windowContainer, { id, title: app.title, content: app.createContent() });
    const entry = windows.register(new ParticleWindow(engine, panel), {
        launcher: button,
        label: app.title,
        size: { width: app.width, height: app.height }
    });
    outlines.register(button, `launcher-${app.id}`);
    connections.register(entry, anchor);
}

const bootOption = new URLSearchParams(window.location.search).get("boot");
boot = new BootSequence({ engine, camera, launcher, branding, windowContainer, status,
    skipButton: document.getElementById("boot-skip"), outlines, connections, setPointerEnabled,
    enabled: bootOption !== "off", preview: bootOption === "preview" });
start();
