import { DotMatrixEngine } from "./engine/DotMatrixEngine.js";
import { WindowManager } from "./windows/WindowManager.js";
import { VirtualCamera } from "./engine/VirtualCamera.js";

export function createWorkspace(canvas, { status, getWorkspace, getWindowArea, preserveOnResize, launcherToggle, onResize, onUpdate, onReady }) {
    const engine = new DotMatrixEngine(canvas);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const camera = new VirtualCamera({ reducedMotion: () => motion.matches });
    engine.camera = camera;
    const pointer = { x: 0, y: 0 };
    let screenPointer = null;
    let pointerEnabled = true;
    function setPointerEnabled(enabled) {
        pointerEnabled = enabled;
        screenPointer = null;
        engine.clearPointer();
    }
    const windows = new WindowManager(engine, {
        status, getWorkspace: () => getWorkspace(engine), getWindowArea, preserveOnResize, launcherToggle
    });
    let lastTime = null;

    function resize() {
        windows.fullscreen?.beforeResize();
        engine.clearPointer();
        engine.resize();
        camera.setViewport(engine.width, engine.height);
        camera.reset({ duration: 0 });
        screenPointer = null;
        onResize?.();
        windows.resize();
        windows.fullscreen?.afterResize();
    }

    function frame(currentTime) {
        const deltaTime = Math.min((currentTime - (lastTime ?? currentTime)) / 1000, 0.05);
        lastTime = currentTime;
        camera.update(deltaTime);
        if (screenPointer) {
            camera.screenToWorld(screenPointer.x, screenPointer.y, pointer);
            engine.setPointer(pointer.x, pointer.y);
        }
        if (!camera.isIdentity || camera.transition) windows.endGestures();
        engine.update(deltaTime);
        windows.update(deltaTime);
        onUpdate?.(deltaTime);
        engine.render(windows.shapeLayers);
        requestAnimationFrame(frame);
    }

    function start() {
        canvas.addEventListener("pointermove", (event) => {
            if (event.pointerType === "mouse" && pointerEnabled) {
                const rect = canvas.getBoundingClientRect();
                screenPointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
                camera.screenToWorld(screenPointer.x, screenPointer.y, pointer);
                engine.setPointer(pointer.x, pointer.y);
            }
        });
        canvas.addEventListener("pointerleave", () => { screenPointer = null; engine.clearPointer(); });
        canvas.addEventListener("pointercancel", () => { screenPointer = null; engine.clearPointer(); });
        window.addEventListener("blur", () => {
            engine.clearPointer();
            screenPointer = null;
            windows.endGestures();
        });
        window.addEventListener("resize", resize);
        resize();
        onReady?.();
        requestAnimationFrame(frame);
    }

    return { engine, windows, camera, start, setPointerEnabled };
}
