export const wavePreviewSettings = {
    propagationDuration: 0.9,
    duration: 0.25,
    easing: "smooth",
    returnDuration: 0.3,
    brightness: 3.2,
    radius: 1.8,
    accent: "#85baff",
    resetDuration: 0.3
};

// Playground only: production never starts waves automatically.
export function bindWaveControls(engine, camera, root = document) {
    const settings = wavePreviewSettings;
    let clickOrigin = false;
    const start = options => engine.waves.start({
        propagationDuration: settings.propagationDuration, duration: settings.duration,
        easing: settings.easing, returnDuration: settings.returnDuration, ...options,
        origin: options.origin ?? camera.screenToWorld(engine.width / 2, engine.height / 2)
    });
    const clean = () => engine.waves.reset({ duration: 0 });
    const pulse = origin => start({ origin, mode: "pulse", properties: {
        brightness: settings.brightness, radius: settings.radius
    } });
    root.querySelector("#wave-white-gray").addEventListener("click", () => {
        clean();
        engine.visuals.animate(undefined, { color: "#fff", brightness: 1 }, {
            duration: 0, source: { system: engine.waves }
        });
        start({ mode: "reset" });
    });
    root.querySelector("#wave-pulse").addEventListener("click", () => { clean(); pulse(); });
    root.querySelector("#wave-color").addEventListener("click", () => {
        clean(); start({ properties: { color: settings.accent } });
    });
    root.querySelector("#wave-inward").addEventListener("click", () => {
        clean(); start({ direction: "inward", mode: "pulse", properties: {
            brightness: settings.brightness, radius: settings.radius
        } });
    });
    root.querySelector("#wave-click-origin").addEventListener("click", event => {
        clickOrigin = !clickOrigin;
        event.currentTarget.setAttribute("aria-pressed", String(clickOrigin));
    });
    root.querySelector("#wave-reset").addEventListener("click", () => {
        engine.waves.reset({ duration: settings.resetDuration });
    });
    engine.canvas.addEventListener("click", event => {
        if (!clickOrigin) return;
        const rect = engine.canvas.getBoundingClientRect();
        pulse(camera.screenToWorld(event.clientX - rect.left, event.clientY - rect.top));
    });
}
