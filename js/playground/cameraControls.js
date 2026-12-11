export const cameraDemoSettings = {
    zoomFactor: 2,
    panFraction: 0.18,
    duration: 0.8,
    revealDuration: 2.5,
    easing: "smooth",
    framePadding: 32
};

export function bindCameraControls({ engine, camera, windows, setPointerEnabled }, controls, status) {
    const settings = cameraDemoSettings;
    let extremeParticle = null;
    const options = () => ({ duration: settings.duration, easing: settings.easing });
    const restoreParticle = () => {
        if (extremeParticle) engine.visuals.reset(extremeParticle, { duration: settings.duration });
        extremeParticle = null;
    };
    const run = (id, action) => document.getElementById(id).addEventListener("click", () => {
        engine.clearPointer();
        status.textContent = "";
        action();
    });
    run("camera-zoom-in", () => camera.zoomAt(engine.width / 2, engine.height / 2, camera.zoom * settings.zoomFactor, options()));
    run("camera-zoom-out", () => camera.zoomAt(engine.width / 2, engine.height / 2, camera.zoom / settings.zoomFactor, options()));
    run("camera-pan", () => camera.animateTo({
        x: camera.x + engine.width * settings.panFraction / camera.zoom,
        y: camera.y + engine.height * settings.panFraction / camera.zoom
    }, options()));
    run("camera-reset", () => { camera.reset(options()); restoreParticle(); setPointerEnabled(true); });
    run("camera-focus", () => {
        const entry = windows.activeWindow ?? windows.stack.find(item => item.preview.isOpen);
        if (!entry?.preview.isOpen) { status.textContent = "Open a test window first."; return; }
        windows.focus(entry);
        const { x, y, columns, rows, spacing } = entry.preview.geometry;
        const availableHeight = controls.getBoundingClientRect().top - engine.canvas.getBoundingClientRect().top;
        if (!camera.frame({ x, y, width: columns * spacing, height: rows * spacing }, {
            ...options(), padding: settings.framePadding,
            area: { x: 0, y: 0, width: engine.width, height: availableHeight }
        })) status.textContent = "Not enough viewport space to frame this window.";
    });
    run("camera-extreme", () => {
        restoreParticle();
        let selected = null, distance = Infinity;
        for (const particle of engine.particles) {
            if (engine.particleOwners.has(particle) || particle.state !== "idle" || particle.x !== particle.homeX || particle.y !== particle.homeY) continue;
            const obscured = windows.stack.some(({ preview }) => {
                if (preview.panel.hidden || !preview.geometry) return false;
                const g = preview.geometry;
                return particle.x >= g.x - 4 && particle.x <= g.x + g.columns * g.spacing + 4 &&
                    particle.y >= g.y - 4 && particle.y <= g.y + g.rows * g.spacing + 4;
            });
            if (obscured) continue;
            const d = (particle.x - engine.width / 2) ** 2 + (particle.y - engine.height / 2) ** 2;
            if (d < distance) { distance = d; selected = particle; }
        }
        if (!selected) { status.textContent = "No unobscured settled particle available. Close or move a test window."; return; }
        extremeParticle = selected;
        setPointerEnabled(false);
        engine.visuals.animate(selected, { color: "#fff", brightness: 1, opacity: 1, radius: selected.originalVisual.radius }, { duration: 0 });
        // A settled free dot avoids a moving coverage center; no simulation state
        // is changed or teleported by this technical preview.
        if (!camera.coverParticle(selected.x, selected.y, selected.originalVisual.radius, options())) {
            status.textContent = "Camera zoom limit is too low to cover this viewport.";
        }
    });
    run("camera-reveal", () => {
        camera.reset({ duration: settings.revealDuration, easing: settings.easing });
        // Keep the selected dot white for the reveal; Reset Camera restores it.
    });
    return () => {
        if (extremeParticle && camera.isIdentity && !camera.transition) {
            restoreParticle();
            setPointerEnabled(true);
        }
    };
}
