import { createMaskTargets, sampleImageMask }
    from "../engine/DotMatrixMask.js";
import { createWorkspace } from "../workspace.js";
import { getWindowArea, ParticleWindow } from "../windows/ParticleWindow.js";
import { createWindowElement } from "../windows/createWindowElement.js";
import { bindVisualControls } from "./visualControls.js";
import { bindCameraControls } from "./cameraControls.js";
import { bindWaveControls } from "./waveControls.js";
import { bindDynamicRecruitmentControls } from "./dynamicRecruitmentControls.js";

const canvas = document.getElementById("dot-matrix");
const symbolButton = document.getElementById("show-symbol");
const openImageButton = document.getElementById("open-image");
const releaseButton = document.getElementById("release-shape");
const imageFile = document.getElementById("image-file");
const shapeStatus = document.getElementById("shape-status");
const playground = document.getElementById("playground");
const particleMode = document.getElementById("window-particle-mode");
const windowContainer = document.getElementById("desktop-windows");
let updateCameraPreview;
const { engine, windows: windowManager, camera, start, setPointerEnabled } = createWorkspace(canvas, {
    status: shapeStatus,
    getWorkspace: (engine) => ({
        x: 0, y: 0, width: engine.width,
        height: Math.min(engine.height, playground.getBoundingClientRect().top - canvas.getBoundingClientRect().top)
    }),
    getWindowArea: (index, workspace) => getWindowArea(index, workspace.width, workspace.height),
    onResize: resetPlayground,
    onUpdate: () => updateCameraPreview?.()
});
for (const label of ["A", "B"]) {
    const id = `window-${label.toLowerCase()}`;
    const panel = createWindowElement(windowContainer, { id, title: `Window ${label}` });
    windowManager.register(
        new ParticleWindow(engine, panel),
        {
            label,
            launcher: document.getElementById(`${id}-open`),
            closeButton: document.getElementById(`${id}-close`)
        }
    );
}
const maskShapeId = "playground-mask";

function syncParticleMode() {
    windowManager.setRecruitment(particleMode.value);
}

particleMode.addEventListener("change", syncParticleMode);
syncParticleMode();
bindDynamicRecruitmentControls();

const symbolMask = [
    ".......#.......",
    "......#.#......",
    ".....#...#.....",
    "....#.....#....",
    "...#...#...#...",
    "..#....#....#..",
    ".#....###....#.",
    "#...#######...#",
    ".#....###....#.",
    "..#....#....#..",
    "...#...#...#...",
    "....#.....#....",
    ".....#...#.....",
    "......#.#......",
    ".......#......."
];

let imageRequest = 0;

// Resize
function resetPlayground() {
    imageRequest++;
    releaseButton.disabled = true;
    shapeStatus.textContent = "";
}

function showMask(mask, spacing) {
    const targets = createMaskTargets(mask, engine.width, engine.height, spacing);

    if (targets.length === 0) {
        shapeStatus.textContent = "No shape found in this mask.";
    } else if (engine.formShape(maskShapeId, targets)) {
        shapeStatus.textContent = "";
        releaseButton.disabled = false;
    } else {
        shapeStatus.textContent = "Not enough available particles for this shape.";
    }
}

symbolButton.addEventListener("click", () => {
    imageRequest++;
    showMask(symbolMask, 12);
});

openImageButton.addEventListener("click", () => {
    imageFile.click();
});

imageFile.addEventListener("change", async () => {
    const [file] = imageFile.files;
    imageFile.value = "";
    if (!file) {
        return;
    }

    const request = ++imageRequest;
    shapeStatus.textContent = "";
    let bitmap;
    try {
        bitmap = await createImageBitmap(file);
        if (request !== imageRequest) {
            return;
        }

        const columns = Math.min(41, Math.floor(engine.width / engine.spacing));
        const rows = Math.min(41, Math.floor(engine.height / engine.spacing));
        showMask(sampleImageMask(bitmap, columns, rows), 8);
    } catch {
        if (request === imageRequest) {
            shapeStatus.textContent = "Could not read this image.";
        }
    } finally {
        bitmap?.close();
    }
});

releaseButton.addEventListener("click", () => {
    imageRequest++;
    engine.releaseShape(maskShapeId);
    releaseButton.disabled = true;
    shapeStatus.textContent = "";
});

// Interaction mode controls
window.addEventListener("keydown", (event) => {

    if (event.code === "Digit1") {

        engine.interactionMode = "repulsion";
        console.log("Interaction: Repulsion");
    }

    if (event.code === "Digit2") {

        engine.interactionMode = "attraction";
        console.log("Interaction: Attraction");
    }
});

bindVisualControls(engine);
bindWaveControls(engine, camera);
updateCameraPreview = bindCameraControls({ engine, camera, windows: windowManager, setPointerEnabled }, playground, shapeStatus);
start();
export { engine, windowManager, camera };
