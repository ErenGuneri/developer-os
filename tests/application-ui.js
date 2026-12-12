const result = document.querySelector("#result");
const frame = document.querySelector("iframe");
const checks = [];
const tick = () => new Promise(resolve => requestAnimationFrame(resolve));

function check(condition, description) {
    if (!condition) throw new Error(description);
    checks.push(description);
}

async function waitFor(predicate) {
    const deadline = performance.now() + 7000;
    while (!predicate()) {
        if (performance.now() > deadline) throw new Error("Timed out waiting for UI fixture");
        await tick();
    }
}

async function load(url) {
    await new Promise(resolve => {
        frame.addEventListener("load", resolve, { once: true });
        frame.src = url;
    });
    return frame.contentDocument;
}

function input(control, value) {
    control.value = value;
    control.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(control, value) {
    control.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true }));
}

try {
    let doc = await load("../ui-playground.html");
    let get = selector => doc.querySelector(selector);
    let styles = element => doc.defaultView.getComputedStyle(element);
    const root = get(".application-ui");
    const preset = color => get(`.ui-swatches input[value="${color}"]`);
    check(doc.querySelectorAll(".ui-swatches input").length === 5 && preset("#2585FF").checked,
        "Five accent presets with the default selected");
    const canvas = get(".ui-signature canvas");
    const context = canvas.getContext("2d");
    const ratio = doc.defaultView.devicePixelRatio;
    const tracePixel = () => Array.from(context.getImageData(Math.round(182 * ratio), Math.round(56 * ratio), 1, 1).data);
    const matchesTrace = expected => tracePixel().every((channel, index) => Math.abs(channel - expected[index]) <= 3);
    check(matchesTrace([37, 133, 255, 255]), "Signature paints the default accent at its trace");
    preset("#00C2FF").click();
    check(get("#accent-value").value === "#00C2FF" && matchesTrace([0, 194, 255, 255]),
        "Accent preset updates the token readout and Canvas");
    input(get('[name="accent"]'), "#7030e0");
    check(!get(".ui-swatch input:checked") && styles(root).getPropertyValue("--app-accent") === "#7030E0",
        "Custom color clears preset selection and reaches the scoped token");
    input(get("#glow"), "70");
    input(get('[name="typeface"]'), "technical");
    check(get("#glow-value").value === "70%" && root.dataset.typeface === "technical"
        && styles(get(".ui-demo")).fontFamily.includes("Bahnschrift"), "Glow and type previews apply live");
    get('.ui-lab-form [type="reset"]').click();
    await tick();
    check(get("#glow-value").value === "35%" && root.dataset.typeface === "system" && preset("#2585FF").checked,
        "Token reset restores all defaults");

    const wide = get(".ui-preview-frame").clientWidth;
    get('input[value="narrow"]').click();
    check(wide > 500 && get(".ui-preview-frame").clientWidth <= 352
        && styles(get(".ui-demo-grid")).gridTemplateColumns.split(" ").length === 1, "Narrow preview reflows with container width");
    get('input[value="wide"]').click();
    check(styles(get(".ui-demo-grid")).gridTemplateColumns.split(" ").length === 2, "Wide preview restores the two-column form");

    const controls = get("#standalone-tab-controls");
    controls.focus();
    key(controls, "ArrowRight");
    const collection = get("#standalone-tab-collection");
    check(doc.activeElement === collection && collection.getAttribute("aria-selected") === "true"
        && get("#standalone-controls").hidden && controls.tabIndex === -1, "Tabs use arrow-key selection and roving focus");
    key(collection, "End");
    check(doc.activeElement === get("#standalone-tab-type") && !get("#standalone-type").hidden, "End opens the typography comparison");
    const search = get("[data-search]");
    collection.click();
    input(search, "json");
    check(doc.querySelectorAll(".ui-demo-list li:not([hidden])").length === 2, "Search matches file types");
    get(".ui-demo-list li:not([hidden]) button").click();
    check(get("[data-file-name]").textContent === "Palette sample"
        && get(".ui-row[aria-pressed=true]").dataset.file === "4", "List selection opens details");
    input(search, "missing filename");
    check(!get("[data-no-results]").hidden, "Search exposes an empty state");
    const clear = get("[data-clear-search]");
    clear.focus();
    check(styles(get(".ui-tooltip")).visibility === "visible", "Icon button exposes its tooltip on focus");
    key(clear, "Escape");
    check(styles(get(".ui-tooltip")).visibility === "hidden", "Escape dismisses the tooltip");
    clear.click();
    check(doc.activeElement === search && search.value === "" && get("[data-no-results]").hidden, "Clear resets the search and returns focus");

    controls.click();
    input(get('[name="level"]'), "81");
    get('input[value="Shared"]').click();
    check(get("progress").value === 81 && get("[data-level]").value === "81%"
        && get("[data-metadata]").textContent === "SHARED / 81%", "Range and radio update the signal preview");
    get('[name="showMetadata"]').click();
    get('[role="switch"]').click();
    check(get("[data-metadata]").hidden && get("progress").value === 0
        && get("[data-monitor]").dataset.active === "false", "Checkbox and switch update metadata and monitoring");
    input(get('[name="preset"]'), "Stage 14A draft");
    input(get('[name="density"]'), "Compact");
    input(get('[name="notes"]'), "Review the matrix.");
    get('[data-sample-form] [type="submit"]').click();
    check(get("[data-apply-result]").textContent === "Applied Stage 14A draft · Compact · Notes included"
        && get("[data-sample-form] button:disabled").textContent === "Export", "Preset form applies inputs and shows a disabled action");
    get('[data-sample-form] [type="reset"]').click();
    await tick();
    check(get("progress").value === 62 && get("[data-apply-result]").textContent === "", "Draft reset restores the monitor and feedback");

    doc = await load("../index.html?boot=off");
    check(doc.querySelectorAll(".desktop-app").length === 9 && !get("#app-ui-preview")
        && get('link[href$="application-ui.css"]') && !get('link[href$="ui-playground.css"]'),
        "Normal desktop keeps nine launchers, shared application tokens and no preview stylesheet");
    doc = await load("../index.html?boot=off&ui=preview");
    await waitFor(() => get('[aria-controls="app-ui-preview"]') && get(".ui-demo-grid"));
    const panel = get("#app-ui-preview");
    const launcher = get('[aria-controls="app-ui-preview"]');
    const scroller = get(".ui-window");
    launcher.click();
    await waitFor(() => !panel.inert);
    check(launcher.dataset.windowState === "open" && panel.parentElement.querySelector("canvas").width > 0,
        "Preview opens through the real ParticleWindow and border layer");
    scroller.scrollTop = 100;
    check(scroller.scrollTop > 0 && panel.scrollTop === 0, "Application scroll is independent of its window chrome");
    input(get('[name="preset"]'), "Preserved draft");
    input(get('[name="level"]'), "78");
    panel.querySelector('[data-window-action="minimize"]').click();
    await waitFor(() => panel.hidden);
    check(launcher.dataset.windowState === "minimized", "Titlebar minimize returns control to the launcher");
    launcher.click();
    await waitFor(() => !panel.inert);
    check(get('[name="preset"]').value === "Preserved draft" && get("progress").value === 78,
        "Minimize and launcher restore keep the same component state");
    scroller.scrollTop = 100;
    const savedScroll = scroller.scrollTop;
    panel.querySelector('[data-window-action="maximize"]').click();
    await waitFor(() => panel.dataset.fullscreen === "full");
    check(panel.style.transform.startsWith("matrix") && panel.clientWidth > 1000 && !panel.inert,
        "Preview uses the camera fullscreen path and stays interactive");
    input(get('[name="level"]'), "47");
    panel.querySelector('[data-window-action="maximize"]').click();
    await waitFor(() => !panel.hasAttribute("data-fullscreen"));
    check(get("progress").value === 47 && get('[name="preset"]').value === "Preserved draft",
        "Fullscreen restore preserves edits made in fullscreen");
    check(savedScroll > 0 && scroller.scrollTop === savedScroll, "Fullscreen restore returns to the original application scroll position");
    frame.style.width = "700px";
    await waitFor(() => panel.clientWidth < 670 && !panel.inert);
    frame.style.width = "440px";
    await waitFor(() => panel.clientWidth < 410 && !panel.inert);
    check(styles(get(".ui-demo-grid")).gridTemplateColumns.split(" ").length === 1
        && scroller.scrollWidth <= scroller.clientWidth && get("progress").value === 47, "Narrow desktop resize reflows and preserves state");

    result.textContent = `PASS (${checks.length})\n${checks.join("\n")}`;
} catch (error) {
    result.textContent = `FAIL: ${error.stack}\nPassed: ${checks.join(", ")}`;
}
