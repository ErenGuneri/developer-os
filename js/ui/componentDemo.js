import { bindTabs } from "./tabs.js";

const tabs = [["controls", "Controls"], ["collection", "Collection"], ["type", "Typography"]];
const files = [
    ["Calibration log", "TXT", "Reference measurements for the grid alignment."],
    ["Frame capture", "PNG", "A static sample of the matrix signature."],
    ["Interface notes", "MD", "Draft notes for application layouts."],
    ["Motion curve", "CSV", "Sample timing values for a control transition."],
    ["Palette sample", "JSON", "Example surface and accent values."],
    ["Reference grid", "SVG", "A vector grid for alignment checks."],
    ["Scale profile", "JSON", "Spacing and component size references."],
    ["Type specimen", "TXT", "Heading, body and metadata samples."]
];

export function createComponentDemo(prefix) {
    const demo = document.createElement("section");
    demo.className = "ui-demo";
    demo.setAttribute("aria-labelledby", `${prefix}-heading`);
    demo.innerHTML = `
        <h2 class="ui-demo-title" id="${prefix}-heading">Interface samples</h2>
        <div class="ui-tabs" role="tablist" aria-label="Component category">
            ${tabs.map(([key, label], index) => `
                <button class="ui-tab" type="button" role="tab" id="${prefix}-tab-${key}"
                    aria-controls="${prefix}-${key}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">${label}</button>
            `).join("")}
        </div>
        <section id="${prefix}-controls" role="tabpanel" aria-labelledby="${prefix}-tab-controls" tabindex="0">
            <form class="ui-demo-grid" data-sample-form>
                <section class="ui-panel ui-demo-stack" aria-labelledby="${prefix}-draft-heading">
                    <header class="ui-section-header">
                        <h3 id="${prefix}-draft-heading">Preset draft</h3>
                        <p class="ui-muted">Apply a sample configuration for this session.</p>
                    </header>
                    <label class="ui-field">Preset name
                        <input class="ui-input" name="preset" value="Matrix preset" placeholder="Name your preset" required maxlength="60">
                    </label>
                    <label class="ui-field">Density
                        <select class="ui-input" name="density">
                            <option>Compact</option>
                            <option selected>Standard</option>
                            <option>Spacious</option>
                        </select>
                    </label>
                    <label class="ui-field">Notes
                        <textarea class="ui-input" name="notes" placeholder="Add a note" rows="2" maxlength="300"></textarea>
                    </label>
                    <hr class="ui-divider">
                    <div class="ui-demo-actions">
                        <button class="ui-button ui-button-primary" type="submit">Apply preset</button>
                        <button class="ui-button" type="reset">Reset draft</button>
                        <button class="ui-button ui-button-text" type="button" data-show-collection>Browse samples</button>
                        <button class="ui-button" type="button" disabled>Export</button>
                    </div>
                </section>
                <section class="ui-panel ui-demo-stack" aria-labelledby="${prefix}-signal-heading">
                    <header class="ui-section-header">
                        <h3 id="${prefix}-signal-heading">Signal controls</h3>
                        <p class="ui-muted">Adjust the channel and watch the level update.</p>
                    </header>
                    <fieldset>
                        <legend>Signal mode</legend>
                        <label class="ui-choice"><input type="radio" name="${prefix}-mode" value="Local" checked> Local</label>
                        <label class="ui-choice"><input type="radio" name="${prefix}-mode" value="Shared"> Shared</label>
                    </fieldset>
                    <label class="ui-choice"><input type="checkbox" name="showMetadata" checked> Show metadata</label>
                    <label class="ui-choice"><input class="ui-switch" type="checkbox" role="switch" name="monitor" checked> Live monitor</label>
                    <label class="ui-field">
                        <span class="ui-token-row">Signal level <output class="ui-meta" for="${prefix}-level" data-level>62%</output></span>
                        <input id="${prefix}-level" type="range" name="level" min="0" max="100" value="62">
                    </label>
                    <hr class="ui-divider">
                    <div class="ui-demo-progress">
                        <progress class="ui-progress" aria-label="Monitor level" max="100" value="62"></progress>
                        <p class="ui-status" data-monitor data-active="true">Monitoring</p>
                        <p class="ui-meta" data-metadata>LOCAL / 62%</p>
                    </div>
                    <p class="ui-muted" role="status" data-apply-result></p>
                </section>
            </form>
        </section>
        <section id="${prefix}-collection" role="tabpanel" aria-labelledby="${prefix}-tab-collection" tabindex="0" hidden>
            <div class="ui-demo-grid">
                <section class="ui-panel ui-demo-stack">
                    <header class="ui-section-header"><h3>Sample files</h3><p class="ui-muted">Filter files and select a row to open its details.</p></header>
                    <div class="ui-demo-search">
                        <label class="ui-field">Search files
                            <input class="ui-input" type="search" placeholder="Name or file type" data-search>
                        </label>
                        <span class="ui-tooltip-anchor">
                            <button class="ui-button ui-button-icon" type="button" aria-label="Clear search"
                                aria-describedby="${prefix}-search-tip" data-clear-search><span aria-hidden="true">×</span></button>
                            <span class="ui-tooltip" role="tooltip" id="${prefix}-search-tip">Reset the file filter</span>
                        </span>
                    </div>
                    <ul class="ui-list ui-scroll ui-demo-list" aria-label="Sample files">
                        ${files.map(([name, type], index) => `
                            <li><button class="ui-row" type="button" data-file="${index}" aria-pressed="false">
                                <span>${name}</span><span class="ui-meta">${type}</span>
                            </button></li>
                        `).join("")}
                    </ul>
                    <p class="ui-empty" role="status" data-no-results hidden>No matching files. Try a different search.</p>
                </section>
                <section class="ui-panel ui-demo-stack" aria-label="File details" aria-live="polite">
                    <div class="ui-empty" data-no-selection>
                        <h3>No file selected</h3>
                        <p class="ui-muted">Choose a file to see its details.</p>
                    </div>
                    <header class="ui-section-header" data-file-detail hidden>
                        <p class="ui-meta" data-file-type></p>
                        <h3 data-file-name></h3>
                        <p class="ui-muted" data-file-description></p>
                    </header>
                </section>
            </div>
        </section>
        <section id="${prefix}-type" role="tabpanel" aria-labelledby="${prefix}-tab-type" tabindex="0" hidden>
            <div class="ui-demo-grid ui-type-grid">
                ${[["system", "System UI"], ["technical", "Technical sans"], ["mono", "Monospace"]].map(([key, label]) => `
                    <section class="ui-panel ui-demo-stack ui-type-${key}">
                        <h3 class="ui-meta">${label}</h3>
                        <p class="ui-type-title">Signal matrix</p>
                        <p class="ui-muted">Inspect channel levels and adjust the preview density.</p>
                        <p class="ui-meta">CH-02 / 62% / LOCAL</p>
                    </section>
                `).join("")}
            </div>
        </section>`;
    return demo;
}

export function bindComponentDemo(demo) {
    const get = selector => demo.querySelector(selector);
    const form = get("[data-sample-form]");
    const fields = form.elements;
    const mode = form.querySelector('input[type="radio"]').name;
    const progress = get("progress");
    const status = get("[data-monitor]");
    const metadata = get("[data-metadata]");
    const applyResult = get("[data-apply-result]");

    function updateMonitor() {
        const level = fields.level.value;
        const enabled = fields.monitor.checked;
        get("[data-level]").value = `${level}%`;
        progress.value = enabled ? Number(level) : 0;
        status.dataset.active = String(enabled);
        status.textContent = enabled ? "Monitoring" : "Monitor paused";
        metadata.hidden = !fields.showMetadata.checked;
        metadata.textContent = `${fields[mode].value.toUpperCase()} / ${level}%`;
    }

    form.addEventListener("input", updateMonitor);
    form.addEventListener("reset", () => queueMicrotask(() => {
        updateMonitor();
        applyResult.textContent = "";
    }));
    form.addEventListener("submit", event => {
        event.preventDefault();
        applyResult.textContent = `Applied ${fields.preset.value} · ${fields.density.value}${fields.notes.value ? " · Notes included" : ""}`;
    });

    bindTabs(get('[role="tablist"]'));
    get("[data-show-collection]").addEventListener("click", () => {
        const tab = get('[role="tab"][id$="-collection"]');
        tab.click();
        tab.focus();
    });

    const search = get("[data-search]");
    const rows = Array.from(demo.querySelectorAll("[data-file]"));
    const clear = get("[data-clear-search]");
    const tooltip = clear.parentElement;

    function filterFiles() {
        const query = search.value.trim().toLowerCase();
        for (const row of rows) {
            const [name, type] = files[row.dataset.file];
            row.parentElement.hidden = !`${name} ${type}`.toLowerCase().includes(query);
        }
        get("[data-no-results]").hidden = rows.some(row => !row.parentElement.hidden);
    }

    search.addEventListener("input", filterFiles);
    clear.addEventListener("click", () => {
        search.value = "";
        filterFiles();
        search.focus();
    });
    clear.addEventListener("keydown", event => {
        if (event.key === "Escape" && !tooltip.hasAttribute("data-dismissed")) {
            tooltip.setAttribute("data-dismissed", "");
            event.stopPropagation();
        }
    });
    clear.addEventListener("blur", () => tooltip.removeAttribute("data-dismissed"));

    for (const row of rows) {
        row.addEventListener("click", () => {
            const [name, type, description] = files[row.dataset.file];
            rows.forEach(item => item.setAttribute("aria-pressed", String(item === row)));
            get("[data-file-name]").textContent = name;
            get("[data-file-type]").textContent = type;
            get("[data-file-description]").textContent = description;
            get("[data-file-detail]").hidden = false;
            get("[data-no-selection]").hidden = true;
        });
    }
}
