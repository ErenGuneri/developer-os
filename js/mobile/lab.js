import { bootControls, bootDefaults } from "./MobileBootSequence.js";

export const minimumCount = 1500;

// key, label, default, minimum, maximum, step, unit
const groups = {
    Identity: [
        ["accent", "Accent color", "#2585ff", "color"],
        ["intensity", "Accent intensity", 1, 0, 1, 0.05]
    ],
    Layout: [
        ["layout", "Network layout", "Constellation", ["Orbit", "Constellation"]],
        ["radius", "Orbit radius", 94, 65, 100, 1, "%"],
        ["core", "Core diameter", 106, 60, 150, 2, "px"],
        ["node", "Node diameter", 56, 46, 74, 2, "px"],
        ["spacing", "Node spacing · long axis", 1.65, 1, 2.5, 0.05, "×"]
    ],
    Constellation: [
        ["constellationWidth", "Constellation width", 1, 0.7, 1.2, 0.05, "×"],
        ["constellationHeight", "Constellation height", 1, 0.7, 1.2, 0.05, "×"],
        ["depthSpread", "Depth spread", 1, 0.35, 1.8, 0.05, "×"],
        ["cameraFov", "Camera field of view", 42, 36, 58, 1, "°"],
        ["cameraDistance", "Camera distance", 1, 0.9, 1.45, 0.05, "×"],
        ["depthFloat", "Depth floating amplitude", 7, 0, 20, 1, "px"]
    ],
    "Organic motion": [
        ["amplitude", "Floating amplitude", 5, 0, 10, 0.5, "px"],
        ["speed", "Floating speed", 1, 0, 3, 0.1, "×"],
        ["wobble", "Angular wobble", 1, 0, 3, 0.1, "°"],
        ["breath", "Breathing intensity", 2, 0, 5, 0.5, "%"]
    ],
    Connections: [
        ["opacity", "Line opacity", 0.36, 0, 1, 0.01],
        ["packetSpeed", "Packet speed", 65, 20, 200, 5, "px/s"],
        ["frequency", "Packet frequency", 0.12, 0, 1, 0.02, "Hz"],
        ["brightness", "Signal intensity", 1, 0, 1, 0.05]
    ],
    Appearance: [
        ["accentRendering", "Accent rendering", "Soft Glow", ["Solid", "Soft Glow"]],
        ["packetRadius", "Packet radius", 2.25, 0.25, 5, 0.05, "px"],
        ["glowIntensity", "Shared glow intensity", 0.75, 0, 0.75, 0.01],
        ["glowSpread", "Shared glow spread", 3, 0.5, 3, 0.1, "px"]
    ],
    Touch: [
        ["reach", "Interaction radius", 86, 20, 180, 2, "px"],
        ["repulsion", "Repulsion strength", 24, 0, 60, 1, "px"],
        ["ripple", "Ripple strength", 4, 0, 28, 1, "px"],
        ["propagation", "Ripple speed", 340, 100, 800, 10, "px/s"],
        ["sensitivity", "Rotation sensitivity", 1, 0.4, 2, 0.05, "×"],
        ["damping", "Momentum damping", 4.5, 2, 10, 0.1, "/s"]
    ],
    Navigation: [
        ["duration", "Camera duration", 1.2, 0.2, 2, 0.05, "s"],
        ["zoom", "Approach strength", 4, 2, 7, 0.1, "×"],
        ["backgroundZoom", "Background zoom per depth", 1.35, 1, 2, 0.01, "×"],
        ["emerge", "Child emergence", 32, 10, 60, 1, "%"],
        ["expansion", "Expansion exponent", 1.3, 0.6, 2.4, 0.1],
        ["detail", "Detail reveal", 72, 55, 90, 1, "%"],
        ["easing", "Easing", "Smooth", ["Smooth", "Quintic", "Linear"]]
    ],
    "Space Odyssey": [
        ["budget", "Creature particles", 3000, minimumCount, 3600, 100],
        ["framing", "Creature framing", 1.65, 1.15, 1.85, 0.05, "×"]
    ],
    "Reading transition": [
        ["showcaseHeight", "Showcase height", 60, 48, 70, 1, "%"],
        ["dockScale", "Docked scale", 0.45, 0.36, 0.58, 0.01, "×"],
        ["dockX", "Dock X offset", 0, -12, 32, 1, "px"],
        ["dockY", "Dock Y offset", 0, -12, 36, 1, "px"],
        ["expansionStrength", "Content expansion", 1, 0.65, 1.1, 0.01, "×"],
        ["overlap", "Showcase overlap", 36, 0, 72, 2, "px"],
        ["scrollRange", "Scroll transition range", 260, 120, 420, 10, "px"],
        ["titleShift", "Title shift", 1, 0.6, 1.4, 0.05, "×"],
        ["backdrop", "Reading backdrop", 0.96, 0.6, 1, 0.02],
        ["indicatorFade", "Indicator fade", 360, 100, 900, 20, "ms"]
    ],
    Rendering: [
        ["grid", "Particle spacing", 20, 10, 32, 1, "px"],
        ["size", "Particle radius", 1.2, 0.5, 2, 0.05, "px"],
        ["light", "Particle brightness", 0.26, 0, 0.8, 0.02],
        ["dpr", "DPR limit", 2, 1, 3, 0.25, "×"]
    ]
};

export const defaults = Object.freeze(Object.fromEntries(
    Object.values(groups).flat().map(([key, , value]) => [key, value])
));

export function setupLab(settings, refresh, resetCamera, boot, replayBoot) {
    const toggle = document.querySelector("#toggle");
    const panel = document.querySelector("#lab");
    const feedback = panel.querySelector("#feedback");
    const preset = panel.querySelector("#preset");
    const sync = [];
    const glowInputs = [];
    toggle.onclick = () => {
        panel.hidden = !panel.hidden;
        toggle.setAttribute("aria-expanded", String(!panel.hidden));
    };
    panel.onkeydown = event => {
        if (event.key === "Escape") {
            toggle.click();
            toggle.focus();
            event.stopPropagation();
        }
    };
    function changed() {
        preset.hidden = true;
        feedback.textContent = "";
        for (const input of glowInputs) input.disabled = settings.accentRendering === "Solid";
        refresh();
    }
    for (const [group, controls] of Object.entries({ ...groups, "Boot sequence": bootControls })) {
        const bootGroup = controls === bootControls;
        const values = bootGroup ? boot : settings;
        const field = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.textContent = group;
        field.append(legend);
        for (const [key, name, , min, max, step, unit = ""] of controls) {
            const select = Array.isArray(min);
            const label = document.createElement("label");
            const input = document.createElement(select ? "select" : "input");
            const value = document.createElement("span");
            value.setAttribute("aria-hidden", "true");
            if (select) {
                for (const option of min) input.add(new Option(option));
            } else if (min === "color") input.type = "color";
            else Object.assign(input, { type: "range", min, max, step });
            input.name = bootGroup ? "boot-" + key : key;
            if (key === "glowIntensity" || key === "glowSpread") {
                glowInputs.push(input);
                input.disabled = settings.accentRendering === "Solid";
            }
            const display = () => {
                input.value = values[key];
                if (!select) {
                    value.textContent = input.value + unit;
                    input.setAttribute("aria-valuetext", value.textContent);
                }
            };
            input.oninput = () => {
                values[key] = input.type === "range" ? input.valueAsNumber : input.value;
                display();
                changed();
            };
            display();
            sync.push(display);
            label.append(name, value, input);
            field.append(label);
        }
        if (group === "Constellation") {
            const button = document.createElement("button");
            button.className = "ui-button";
            button.id = "reset-camera";
            button.textContent = "Reset Camera Orientation";
            button.onclick = () => {
                resetCamera();
                feedback.textContent = "Camera orientation restored";
            };
            field.append(button);
        }
        if (bootGroup) {
            const button = document.createElement("button");
            button.className = "ui-button";
            button.id = "replay-boot";
            button.textContent = "Replay Boot";
            button.onclick = () => { feedback.textContent = replayBoot(); };
            field.append(button);
        }
        panel.querySelector("#controls").append(field);
    }
    panel.querySelector("#reset").onclick = () => {
        Object.assign(settings, defaults);
        Object.assign(boot, bootDefaults);
        for (const display of sync) display();
        changed();
        feedback.textContent = "Defaults restored";
    };
    panel.querySelector("#copy").onclick = async () => {
        const json = JSON.stringify({ schema: 1, mobile: settings, boot }, null, 2);
        try {
            await navigator.clipboard.writeText(json);
            preset.hidden = true;
            feedback.textContent = "Preset copied";
        } catch {
            feedback.textContent = "Select and copy the preset below.";
            preset.hidden = false;
            preset.value = json;
            preset.focus();
            preset.select();
        }
    };
}
