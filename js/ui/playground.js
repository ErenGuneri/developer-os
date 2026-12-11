import { bindComponentDemo, createComponentDemo } from "./componentDemo.js";

const accents = ["#2585FF", "#005EFF", "#009DFF", "#00C2FF", "#3665FF"];
const root = document.querySelector(".ui-playground");
const frame = root.querySelector(".ui-preview-frame");
const demo = createComponentDemo("standalone");
frame.append(demo);
bindComponentDemo(demo);
root.querySelector(".ui-segmented").addEventListener("change", event => {
    frame.dataset.width = event.target.value;
});

const form = root.querySelector(".ui-lab-form");
const { accent, glow, typeface } = form.elements;
const swatches = form.querySelector(".ui-swatches");
const canvas = root.querySelector(".ui-signature canvas");
const width = canvas.width;
const height = canvas.height;
const ratio = window.devicePixelRatio;
canvas.width = Math.round(width * ratio);
canvas.height = Math.round(height * ratio);
const context = canvas.getContext("2d");
context?.scale(canvas.width / width, canvas.height / height);

for (const [index, color] of accents.entries()) {
    const label = document.createElement("label");
    label.className = "ui-swatch";
    label.title = color;
    label.style.setProperty("--swatch-color", color);
    label.innerHTML = `<input class="ui-visually-hidden" type="radio" name="preset" value="${color}"
        aria-label="${color}" ${index === 0 ? "checked" : ""}><span aria-hidden="true"></span>`;
    swatches.append(label);
}

function drawSignature(color, intensity) {
    if (!context) return;
    const styles = getComputedStyle(root);
    const glowRadius = parseFloat(styles.getPropertyValue("--app-glow-radius"));
    context.clearRect(0, 0, width, height);
    for (let row = -4; row <= 4; row++) {
        for (let column = -11; column <= 11; column++) {
            const steps = Math.abs(column) + Math.abs(row);
            const trace = steps === 5 || (row === 0 && Math.abs(column) >= 5);
            const core = steps <= 2;
            context.fillStyle = trace ? color : core ? styles.getPropertyValue("--app-text") : styles.getPropertyValue("--app-border");
            context.globalAlpha = trace || core ? 1 : 0.64;
            context.shadowBlur = trace ? glowRadius * ratio : 0;
            context.shadowColor = `${color}${Math.round(intensity * 255).toString(16).padStart(2, "0")}`;
            context.beginPath();
            context.arc(width / 2 + column * 10, height / 2 + row * 10, trace || core ? 1.75 : 1.05, 0, Math.PI * 2);
            context.fill();
        }
    }
    context.globalAlpha = 1;
}

function updateTokens() {
    const color = accent.value.toUpperCase();
    const intensity = Number(glow.value) / 100;
    root.style.setProperty("--app-accent", color);
    root.style.setProperty("--app-glow-intensity", intensity);
    root.dataset.typeface = typeface.value;
    form.querySelector("#accent-value").value = color;
    form.querySelector("#glow-value").value = `${glow.value}%`;
    for (const preset of form.elements.preset) preset.checked = preset.value === color;
    drawSignature(color, intensity);
}

form.addEventListener("input", event => {
    if (event.target.name === "preset") accent.value = event.target.value;
    updateTokens();
});
form.addEventListener("reset", () => queueMicrotask(updateTokens));
updateTokens();
