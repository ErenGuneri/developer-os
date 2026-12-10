import { DotMatrixEngine }
    from "./engine/DotMatrixEngine.js";

const canvas = document.getElementById("dot-matrix");
const engine = new DotMatrixEngine(canvas);

let lastTime = null;

// Resize
function resize() {

    engine.clearPointer();
    engine.resize();
}

// Game loop
function gameLoop(currentTime) {

    if (lastTime === null) {
        lastTime = currentTime;
    }

    const deltaTime = Math.min(
        (currentTime - lastTime) / 1000,
        0.05
    );

    lastTime = currentTime;

    engine.update(deltaTime);
    engine.render();

    requestAnimationFrame(gameLoop);
}

// Pointer input
canvas.addEventListener("pointermove", (event) => {

    if (event.pointerType !== "mouse") {
        return;
    }

    const rect = canvas.getBoundingClientRect();

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    engine.setPointer(x, y);
});

canvas.addEventListener("pointerleave", () => {
    engine.clearPointer();
});

canvas.addEventListener("pointercancel", () => {
    engine.clearPointer();
});

window.addEventListener("blur", () => {
    engine.clearPointer();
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

window.addEventListener("resize", resize);

// Initialize engine
resize();

// Start game loop
requestAnimationFrame(gameLoop);