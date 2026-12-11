export const visualDemoSettings = {
    duration: 0.7,
    easing: "smooth",
    accentColor: "#85baff",
    pulseBrightness: 2.8,
    pulseRadius: 2,
    pulseDuration: 0.35,
    pulseReturnDuration: 0.65,
    randomFraction: 0.12,
    randomDelay: 0.35,
    randomOpacity: 0.45
};

export function bindVisualControls(engine) {
    const settings = visualDemoSettings;
    const options = () => ({ duration: settings.duration, easing: settings.easing });
    document.getElementById("visual-white").addEventListener("click", () => {
        engine.visuals.animate(undefined, { color: "#ffffff", brightness: 1 }, options());
    });
    document.getElementById("visual-reset").addEventListener("click", () => engine.visuals.reset(undefined, options()));
    document.getElementById("visual-pulse").addEventListener("click", () => {
        engine.visuals.pulse(undefined, { brightness: settings.pulseBrightness, radius: settings.pulseRadius }, {
            ...options(), duration: settings.pulseDuration, returnDuration: settings.pulseReturnDuration
        });
    });
    document.getElementById("visual-color").addEventListener("click", () => {
        engine.visuals.animate(undefined, { color: settings.accentColor, brightness: 1 }, options());
    });
    document.getElementById("visual-random").addEventListener("click", () => {
        for (const particle of engine.particles) {
            if (Math.random() >= settings.randomFraction) continue;
            engine.visuals.pulse(particle, {
                color: settings.accentColor, brightness: settings.pulseBrightness,
                radius: settings.pulseRadius, opacity: settings.randomOpacity
            }, { ...options(), delay: Math.random() * settings.randomDelay });
        }
    });
}
