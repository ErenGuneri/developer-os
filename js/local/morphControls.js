// Playground controls only. Changing timing edits the next command, not the
// clock of an in-flight transition; resetting this panel never replaces art.
export function bindMorphControls(view, root, defaultMode = "relay") {
    root.classList.add("particle-tuning");
    root.innerHTML = '<h3>Morph choreography</h3><label>Morph mode<select class="ui-input" data-morph-mode><option value="direct">Direct</option><option value="relay">Relay</option><option value="orbit">Orbit</option></select></label>';
    const details = document.createElement("details"); details.dataset.modes = "relay orbit";
    details.innerHTML = '<summary>Timing and flare</summary><div class="particle-tuning"></div>';
    const parameters = details.querySelector("div"); root.append(details);
    const fields = [
        ["dispersionDuration", "Dispersion duration (s)", 0, 2, 0.05, "relay"],
        ["rotationDuration", "Relay rotation duration (s)", 0, 2, 0.05, "relay"],
        ["formationDuration", "Formation duration (s)", 0, 2, 0.05, "relay"],
        ["relayRotation", "Relay rotation (degrees)", 0, 180, 5, "relay"],
        ["orbitDuration", "Orbit duration (s)", 0, 3, 0.05, "orbit"],
        ["orbitRotation", "Orbit rotation (degrees)", 0, 180, 5, "orbit"],
        ["orbitStrength", "Orbit strength", 0, 1, 0.05, "orbit"],
        ["stagger", "Formation stagger (s)", 0, 0.15, 0.01, "relay orbit"],
        ["flareIntensity", "Transition flare", 0, 1, 0.05, "relay orbit"]
    ];
    for (const [key, label, min, max, step, modes] of fields) {
        const wrapper = document.createElement("label"); wrapper.dataset.modes = modes;
        wrapper.innerHTML = `<span>${label}<output></output></span><input type="range" data-morph="${key}" min="${min}" max="${max}" step="${step}">`;
        parameters.append(wrapper);
    }
    const direction = document.createElement("label"); direction.dataset.modes = "relay orbit";
    direction.innerHTML = 'Rotation direction<select class="ui-input" data-morph="direction"><option value="1">Clockwise</option><option value="-1">Counterclockwise</option></select>';
    parameters.append(direction);
    const resetButton = document.createElement("button"); resetButton.type = "button"; resetButton.className = "ui-button";
    resetButton.textContent = "Reset Morph Settings"; resetButton.dataset.resetMorph = ""; root.append(resetButton);
    function sync() {
        root.querySelector("[data-morph-mode]").value = view.morphSettings.mode;
        for (const control of root.querySelectorAll("[data-morph]")) {
            control.value = view.morphSettings[control.dataset.morph];
            const output = control.closest("label").querySelector("output"); if (output) output.value = control.value;
        }
        for (const element of root.querySelectorAll("[data-modes]")) element.hidden = !element.dataset.modes.split(" ").includes(view.morphSettings.mode);
    }
    function reset() { view.resetMorphSettings(); view.configureMorph({ mode: defaultMode }); sync(); }
    root.addEventListener("input", event => {
        if (event.target.dataset.morph) view.configureMorph({ [event.target.dataset.morph]: Number(event.target.value) });
        if (event.target.matches("[data-morph-mode]")) view.configureMorph({ mode: event.target.value });
        sync();
    });
    resetButton.addEventListener("click", reset); reset();
    return { reset, sync };
}
