import { recruitmentSettings, dynamicRecruitmentDefaults, dynamicRecruitmentRanges, configureDynamicRecruitment } from "../engine/DynamicParticleRecruitment.js";
import { settledRecruitmentSettings, settledRecruitmentDefaults, configureSettledRecruitment } from "../engine/SettledParticleRecruitment.js";

const fields = [
    ["intervalSeconds", "Scan interval", 1000, 5, "ms", "Time between bounded scan passes."],
    ["movementThreshold", "Movement threshold", 1, 1, "px", "Accumulated movement before scanning the border again."],
    ["minimumHomeDistance", "Home-distance threshold", 1, 2, "px", "Replace only when a border dot is this far from home."],
    ["minimumImprovement", "Minimum improvement", 1, 1, "px", "Required improvement in distance to the new dot's home."],
    ["searchRadius", "Search radius", 1, 1, "px", "Maximum grid-home search radius per target."],
    ["targetsPerPass", "Scan budget", 1, 1, "targets/pass", "Maximum border slots examined in one pass."],
    ["replacementsPerPass", "Handoff budget", 1, 1, "handoffs/pass", "Maximum new replacements in one pass."],
    ["maxConcurrentReplacements", "Concurrent handoffs", 1, 1, "handoffs", "Cap for new work; existing handoffs are not cancelled."],
    ["joinDistance", "Join distance", 1, 1, "px", "Distance at which the replacement can begin fading in."],
    ["fadeInSeconds", "Handoff fade", 1000, 5, "ms", "Fade once the new dot can cover its border slot."]
];
export const dynamicPreset = () => JSON.stringify({ schema: 1, mode: document.getElementById("window-particle-mode").value,
    settings: { ...recruitmentSettings }, settled: { ...settledRecruitmentSettings } }, null, 2);
export function bindDynamicRecruitmentControls() {
    const host = document.getElementById("dynamic-recruitment-fields"), controls = new Map();
    const status = document.getElementById("dynamic-preset-status"), fallback = document.getElementById("dynamic-preset-fallback"), preset = document.getElementById("dynamic-preset-output");
    function sync() {
        for (const [key, input, output, scale, unit] of controls.values()) {
            const value = Math.round((key === "settleDelay" ? settledRecruitmentSettings[key] : recruitmentSettings[key]) * scale * 1e6) / 1e6;
            input.value = value; output.value = `${value} ${unit}`;
        }
        preset.value = dynamicPreset();
    }
    for (const [key, title, scale, step, unit, description] of [...fields,
        ["settleDelay", "Settle Delay", 1, 0.01, "s", "Settled only: wait after the latest drag or resize release (0–1 second)."]]) {
        const label = document.createElement("label"), caption = document.createElement("span"), input = document.createElement("input"), output = document.createElement("output"), help = document.createElement("small");
        caption.textContent = title; caption.append(output); input.id = `dynamic-${key}`; input.type = "range";
        const [min, max] = key === "settleDelay" ? [0, 1] : dynamicRecruitmentRanges[key]; input.min = min * scale; input.max = max * scale; input.step = step;
        output.htmlFor = input.id; help.id = `${input.id}-help`; help.textContent = description; input.setAttribute("aria-describedby", help.id);
        label.htmlFor = input.id; label.append(caption, input, help); host.append(label);
        controls.set(key, [key, input, output, scale, unit]);
        input.addEventListener("input", () => {
            (key === "settleDelay" ? configureSettledRecruitment : configureDynamicRecruitment)({ [key]: input.valueAsNumber / scale });
            status.textContent = "Live recruitment settings updated."; sync();
        });
    }
    document.getElementById("dynamic-reset").addEventListener("click", () => {
        configureDynamicRecruitment(dynamicRecruitmentDefaults); configureSettledRecruitment(settledRecruitmentDefaults);
        sync(); status.textContent = "Dynamic and Settled defaults restored.";
    });
    document.getElementById("dynamic-copy").addEventListener("click", async () => {
        preset.value = dynamicPreset();
        try {
            if (!navigator.clipboard?.writeText) throw Error("Clipboard unavailable");
            await navigator.clipboard.writeText(preset.value); fallback.hidden = true; status.textContent = "Recruitment preset copied (engine units: seconds and CSS pixels).";
        } catch {
            fallback.hidden = false; preset.focus(); preset.select(); status.textContent = "Select and copy the preset JSON below.";
        }
    });
    document.getElementById("window-particle-mode").addEventListener("change", sync);
    sync();
}
