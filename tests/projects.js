const frame = document.querySelector("iframe");
const result = document.getElementById("result");
const checks = [];
function check(condition, label) {
    if (!condition) throw new Error(label);
    checks.push(label);
}
const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
async function waitFor(condition, label) {
    for (let attempt = 0; attempt < 300; attempt++) {
        if (condition()) return;
        await tick();
    }
    throw new Error(label);
}
function load() {
    const loaded = new Promise(resolve => frame.addEventListener("load", resolve, { once: true }));
    frame.src = "../index.html?boot=off";
    return loaded;
}
const get = selector => frame.contentDocument.querySelector(selector);
const all = selector => [...frame.contentDocument.querySelectorAll(selector)];
const css = element => frame.contentWindow.getComputedStyle(element);
const view = () => get(".projects-app").dataset.projectsView;
const heading = () => get(".projects-intro h3").textContent;
const action = name => get(`#app-projects [data-window-action="${name}"]`).click();
const key = (element, name) => element.dispatchEvent(new frame.contentWindow.KeyboardEvent("keydown", {
    key: name, bubbles: true, cancelable: true
}));
const overflowFree = element => element.scrollWidth <= element.clientWidth + 1;

function separate(buttons) {
    const boxes = buttons.map(node => node.getBoundingClientRect());
    return boxes.every((a, i) => boxes.slice(i + 1).every(b =>
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top));
}

try {
    await load();
    await waitFor(() => get(".projects-app"), "Production app initializes");
    const launcher = get('[aria-controls="app-projects"]');
    const panel = get("#app-projects");
    const detail = get(".projects-detail");
    const network = get(".projects-network");
    const explorer = get(".projects-explorer");
    const nodes = all(".projects-node");
    const rows = all(".projects-row");
    const [networkButton, explorerButton] = all(".projects-view");
    const [overview, development, gallery] = all(".projects-detail [role=tab]");
    const back = get(".projects-back");

    check(all(".desktop-app").length === 9 && all(".application-placeholder").length === 8
        && all(".application-placeholder").every(el => el.textContent === "Application placeholder")
        && !panel.querySelector(".application-placeholder"), "Only the production Projects launcher replaces its placeholder");
    launcher.click();
    await waitFor(() => !panel.inert, "Projects opens");
    check(panel.offsetWidth === 640 && panel.offsetHeight === 410
        && panel.parentElement.querySelector("canvas").width > 0, "The original 640 × 410 ParticleWindow and border are used");
    check(view() === "network" && !network.hidden && detail.hidden && explorer.hidden && back.hidden,
        "Network is the normal initial view");
    check(nodes.length === 3 && nodes.every(node => node.type === "button") && separate([...nodes, get(".projects-hub")])
        && overflowFree(network) && network.scrollHeight === network.clientHeight, "Normal network has readable, separate targets without scroll");
    nodes[1].focus();
    check(frame.contentDocument.activeElement === nodes[1], "Project nodes accept keyboard focus");
    nodes[1].click();
    check(heading() === "Two Man Job" && network.hidden && !detail.hidden && !back.hidden
        && frame.contentDocument.activeElement === get(".projects-intro h3"), "Node opens detail and moves focus to its heading");
    check(get(".projects-metadata").hidden && get(".projects-actions").hidden && get(".projects-hero svg"),
        "Missing optional data is omitted and visual slot is present");
    overview.focus();
    key(overview, "ArrowRight");
    check(frame.contentDocument.activeElement === development && development.getAttribute("aria-selected") === "true"
        && overview.tabIndex === -1 && get("#projects-panel-0").hidden, "Accessible tabs use roving focus and show the selected panel");
    key(development, "End");
    check(frame.contentDocument.activeElement === gallery && get("#projects-panel-2").textContent.includes("No project media"),
        "End opens the empty gallery and focuses its tab");
    back.click();
    check(!network.hidden && nodes[1].hasAttribute("aria-current") && frame.contentDocument.activeElement === nodes[1],
        "Back restores the network, selected node and keyboard focus");
    explorerButton.click();
    check(view() === "explorer" && !explorer.hidden && !detail.hidden && rows[1].hasAttribute("aria-current")
        && heading() === "Two Man Job" && gallery.getAttribute("aria-selected") === "true", "Explorer shares selection and the active tab");
    check(overflowFree(explorer) && overflowFree(detail) && css(get(".projects-workspace")).gridTemplateColumns.split(" ").length === 2,
        "Explorer fits the normal window in two columns");
    rows[2].focus();
    rows[2].click();
    check(heading() === "HANG OUT" && get(".projects-detail") === detail && rows[2].hasAttribute("aria-current"),
        "Explorer selects another project in the same detail component");
    networkButton.click();
    check(!network.hidden && nodes[2].hasAttribute("aria-current"), "Switching back retains Network overview and Explorer selection");
    nodes[2].click();
    explorerButton.click();
    networkButton.click();
    check(!detail.hidden && heading() === "HANG OUT" && !back.hidden, "Detail navigation survives switching modes");
    back.click();
    explorerButton.click();

    // Give provisional detail the scroll height that confirmed project content will need.
    const scrollFixture = frame.contentDocument.createElement("div");
    scrollFixture.style.minHeight = "550px";
    get("#projects-panel-2").append(scrollFixture);
    detail.scrollTop = 10_000;
    const scroll = detail.scrollTop;
    check(scroll > 0, "Application detail scrolls within its window");
    rows[2].click();
    development.click();
    gallery.click();
    check(detail.scrollTop === scroll, "Current project and returning to a tab preserve its scroll position");
    networkButton.click();
    explorerButton.click();
    check(detail.scrollTop === scroll, "Changing modes preserves detail scroll");
    action("minimize");
    await waitFor(() => panel.hidden, "Projects minimizes");
    launcher.click();
    await waitFor(() => !panel.inert, "Projects restores from launcher");
    check(get(".projects-detail") === detail && heading() === "HANG OUT" && detail.scrollTop === scroll,
        "Minimize and restore retain the detail and scroll");
    action("maximize");
    await waitFor(() => panel.dataset.fullscreen === "full", "Projects enters camera fullscreen");
    check(heading() === "HANG OUT" && !explorer.hidden && panel.clientWidth > 1000, "Fullscreen uses the same Projects state");
    action("maximize");
    await waitFor(() => !panel.hasAttribute("data-fullscreen"), "Projects exits fullscreen");
    check(detail.scrollTop === scroll && panel.offsetWidth === 640, "Fullscreen restore returns to the original detail scroll and size");

    frame.style.width = "390px";
    frame.style.height = "750px";
    await waitFor(() => panel.offsetWidth < 390, "Window resizes to narrow available width");
    check(view() === "explorer" && heading() === "HANG OUT" && overflowFree(detail) && overflowFree(explorer)
        && css(get(".projects-workspace")).gridTemplateColumns.split(" ").length === 1,
        "Narrow layout stacks Explorer without losing the chosen view or selection");
    networkButton.click();
    back.click();
    check(css(get(".projects-compact-line")).display !== "none" && separate([...nodes, get(".projects-hub")])
        && overflowFree(network), "Network is still available and separates targets at narrow widths");
    frame.style.width = "1200px";
    await tick();
    await tick();
    action("maximize");
    await waitFor(() => panel.dataset.fullscreen === "full" && css(get(".projects-compact-line")).display === "none",
        "Wider fullscreen content restores wide network layout");
    check(view() === "network" && nodes[2].hasAttribute("aria-current"), "Resize respects explicit choice and selection");
    action("maximize");
    await waitFor(() => !panel.hasAttribute("data-fullscreen"), "Restore after resizing");

    action("close");
    await waitFor(() => panel.hidden, "Projects closes");
    launcher.click();
    await waitFor(() => !panel.inert, "Projects reopens");
    check(get(".projects-detail") === detail && nodes[2].hasAttribute("aria-current"),
        "Close and reopen retain session navigation");
    check(!panel.querySelector("canvas") && !frame.contentWindow.performance.getEntriesByType("resource")
        .some(entry => /\/vendor\/three\/|ThreePointCloudRenderer|PointCloudCanvas/.test(entry.name)),
        "Projects uses static visuals without launching a point-cloud renderer");

    frame.style.width = "390px";
    await load();
    await waitFor(() => get(".projects-app"), "Mobile Projects initializes");
    get('[aria-controls="app-projects"]').click();
    await waitFor(() => view() === "explorer" && !get("#app-projects").inert, "Small content selects Explorer on first launch");
    check(heading() === "Space Odyssey" && overflowFree(get(".projects-detail")) && all(".projects-view").every(button => button.offsetWidth),
        "Small windows initially use Explorer and keep both views available");
    const reduce = frame.contentWindow.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) check(parseFloat(css(get(".projects-view")).transitionDuration) === 0,
        "Reduced motion disables Projects control transitions");
    result.textContent = `PASS (${checks.length})\n${checks.join("\n")}`;
} catch (error) {
    result.textContent = `FAIL: ${error.stack}\nPassed: ${checks.join(", ")}`;
}
