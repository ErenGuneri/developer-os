import { DotMatrixEngine } from "./engine/DotMatrixEngine.js";
import { WindowManager } from "./windows/WindowManager.js";

export function createWorkspace(canvas, { status, getWorkspace, getWindowArea, preserveOnResize, onResize, onUpdate }) {
    const engine = new DotMatrixEngine(canvas);
    const windows = new WindowManager(engine, {
        status, getWorkspace: () => getWorkspace(engine), getWindowArea, preserveOnResize
    });
    let lastTime = null;

    function resize() {
        engine.clearPointer();
        engine.resize();
        onResize?.();
        windows.resize();
    }

    function frame(currentTime) {
        const deltaTime = Math.min((currentTime - (lastTime ?? currentTime)) / 1000, 0.05);
        lastTime = currentTime;
        engine.update(deltaTime);
        windows.update(deltaTime);
        onUpdate?.(deltaTime);
        engine.render(windows.shapeLayers);
        requestAnimationFrame(frame);
    }

    function start() {
        canvas.addEventListener("pointermove", (event) => {
            if (event.pointerType === "mouse") {
                const rect = canvas.getBoundingClientRect();
                engine.setPointer(event.clientX - rect.left, event.clientY - rect.top);
            }
        });
        canvas.addEventListener("pointerleave", () => engine.clearPointer());
        canvas.addEventListener("pointercancel", () => engine.clearPointer());
        window.addEventListener("blur", () => {
            engine.clearPointer();
            windows.endGestures();
        });
        window.addEventListener("resize", resize);
        resize();
        requestAnimationFrame(frame);
    }

    return { engine, windows, start };
}
