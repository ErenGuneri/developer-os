const frame = document.querySelector("iframe");
const result = document.getElementById("result");
const checks = [];
function check(condition, label) {
    if (!condition) throw new Error(label);
    checks.push(label);
}
const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
async function waitFor(condition, label, frames = 300) {
    for (let attempt = 0; attempt < frames; attempt++) {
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
const heroPosition = () => get(".projects-hero").getBoundingClientRect();
const world = () => get(".projects-world");
const settled = () => !get(".projects-workspace").matches(".is-camera-moving, .is-artwork-moving");
function cameraMatrix() {
    const transform = css(world()).transform;
    return new frame.contentWindow.DOMMatrix(transform === "none" ? undefined : transform);
}
const closeTo = (a, b, tolerance = 1) => Math.abs(a - b) < tolerance;
const sameBox = (a, b) => ["x", "y", "width", "height"].every(key => closeTo(a[key], b[key]));
function linkMeets(index, box) {
    const line = all(".projects-connections line")[index];
    const endpoint = new frame.contentWindow.DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value)
        .matrixTransform(line.getScreenCTM());
    return closeTo(endpoint.x, box.x + box.width / 2) && closeTo(endpoint.y, box.y + box.height / 2);
}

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
    const scroller = get(".projects-detail-scroll");
    const network = get(".projects-network");
    const explorer = get(".projects-explorer");
    const nodes = all(".projects-node");
    const rows = all(".projects-row");
    const [networkButton, explorerButton] = all(".projects-view");
    const [overview, development, gallery] = all(".projects-detail [role=tab]");
    const back = get(".projects-back");
    const reduced = frame.contentWindow.matchMedia("(prefers-reduced-motion: reduce)").matches;

    check(all(".desktop-app").length === 9 && all(".application-placeholder").length === 8
        && all(".application-placeholder").every(el => el.textContent === "Application placeholder")
        && !panel.querySelector(".application-placeholder"), "Only the production Projects launcher replaces its placeholder");
    launcher.click();
    await waitFor(() => !panel.inert, "Projects opens");
    check(panel.offsetWidth === 800 && panel.offsetHeight === 512
        && panel.parentElement.querySelector("canvas").width > 0, "Projects opens at 800 × 512 with a particle border");
    check(view() === "network" && !network.hidden && detail.hidden && explorer.hidden && back.hidden,
        "Network is the normal initial view");
    check(nodes.length === 7 && nodes.every(node => node.type === "button") && separate([...nodes, get(".projects-hub")])
        && overflowFree(network) && network.scrollHeight === network.clientHeight, "Normal network has readable, separate targets without scroll");
    const nodeRect = nodes[1].getBoundingClientRect();
    const anchor = nodes[1].querySelector(".projects-symbol");
    const sourceArt = anchor.firstElementChild;
    const anchorRect = anchor.getBoundingClientRect();
    if (reduced) {
        await tick();
        check(sameBox(anchorRect, anchor.getBoundingClientRect()) && get(".projects-signal").getAttribute("opacity") === "0",
            "Reduced motion holds network anchors and signals still");
    } else {
        await waitFor(() => !sameBox(anchorRect, anchor.getBoundingClientRect()), "Node floats");
        check(sameBox(nodeRect, nodes[1].getBoundingClientRect()) && linkMeets(1, anchor.getBoundingClientRect()),
            "The moving symbol tracks its connection without moving the button hit area");
    }
    nodes[1].focus();
    check(frame.contentDocument.activeElement === nodes[1], "Project nodes accept keyboard focus");
    const original = sourceArt.getBoundingClientRect();
    const neighbor = nodes[0].getBoundingClientRect();
    const hub = get(".projects-hub").getBoundingClientRect();
    const gap = Math.abs(hub.x - neighbor.x);
    const workspaceTop = get(".projects-workspace").getBoundingClientRect().top;
    nodes[1].click();
    let lastFlightBox;
    if (!reduced) {
        check(world().contains(sourceArt) && cameraMatrix().isIdentity
            && sameBox(original, sourceArt.getBoundingClientRect()) && network.inert && detail.inert
            && closeTo(workspaceTop, get(".projects-workspace").getBoundingClientRect().top),
            "The whole scene starts at exact identity, preserving the artwork box and header");
        await waitFor(() => sourceArt.getBoundingClientRect().width > original.width + 12, "Symbol grows in flight");
        const moved = nodes[0].getBoundingClientRect();
        const movedHub = get(".projects-hub").getBoundingClientRect();
        const matrix = cameraMatrix();
        check(!settled() && matrix.a > 1.1 && matrix.a === matrix.d
            && !sameBox(neighbor, moved) && closeTo(Math.abs(movedHub.x - moved.x), gap * matrix.a, 2),
            "Uniform zoom moves nonselected nodes and increases their distance from the hub");
        check(linkMeets(1, sourceArt.getBoundingClientRect())
            && linkMeets(0, nodes[0].querySelector(".projects-symbol").getBoundingClientRect()),
            "Connections stay attached to both transformed nodes");
        const preparedHero = heroPosition();
        await waitFor(() => Number(css(scroller).opacity) > 0.15 && Number(css(scroller).opacity) < 0.85,
            "The right pane emerges in mid-zoom");
        check(!settled() && sameBox(heroPosition(), preparedHero) && css(scroller).overflowX === "hidden",
            "Detail reveal keeps its measured destination and clips horizontal motion");
        for (let i = 0; i < 300 && !settled(); i++) {
            lastFlightBox = sourceArt.getBoundingClientRect();
            await tick();
        }
    }
    await waitFor(settled, "Forward flight settles");
    check(heading() === "Two Man Job" && network.hidden && !detail.hidden && !back.hidden
        && frame.contentDocument.activeElement === get(".projects-intro h3"), "Node opens detail and moves focus to its heading");
    const hero = get(".projects-hero").getBoundingClientRect();
    const art = sourceArt.getBoundingClientRect();
    check(get(".projects-hero svg") === sourceArt && art.top >= hero.top - 1 && art.bottom <= hero.bottom + 1
        && closeTo(art.width, art.height) && closeTo(art.x + art.width / 2, hero.x + hero.width / 2)
        && closeTo(art.y + art.height / 2, hero.y + hero.height / 2),
        "The hero receives the original square SVG, centered within its visual area");
    const right = scroller.getBoundingClientRect();
    check(closeTo(hero.width / detail.clientWidth, 0.42, 0.01) && closeTo(hero.right, right.left)
        && closeTo(hero.top, right.top), "Network detail uses a 42% left pane and a separate right pane");
    if (!reduced) check(sameBox(lastFlightBox, art), "The network camera and hero meet without a last-frame jump");
    await waitFor(() => get(".project-example"), "Two Man Job example loads");
    check(get(".projects-metadata").textContent.includes("Unity") && get(".projects-actions").hidden && get(".projects-hero svg"),
        "Missing optional data is omitted and visual slot is present");
    overview.focus();
    key(overview, "ArrowRight");
    check(frame.contentDocument.activeElement === development && development.getAttribute("aria-selected") === "true"
        && overview.tabIndex === -1 && get("#projects-panel-0").hidden, "Accessible tabs use roving focus and show the selected panel");
    key(development, "End");
    check(frame.contentDocument.activeElement === gallery && gallery.textContent === "Try it" && get("#projects-panel-2").textContent.includes("Mark"),
        "End opens the dialogue example and focuses its tab");
    const output = () => get(".project-example output").textContent;
    const choose = label => all(".project-example button").find(button => button.textContent === label).click();
    choose("Helpful");
    check(output().startsWith("Partial success"), "A different personality changes the inspection result");
    const heroBox = sourceArt.getBoundingClientRect();
    back.click();
    if (!reduced) {
        await waitFor(() => world().contains(sourceArt), "Point cloud hands back to the network symbol");
        check(world().contains(sourceArt) && cameraMatrix().a > 1 && sameBox(heroBox, sourceArt.getBoundingClientRect()),
            "Reverse begins at the matching zoomed-in view of the same artwork");
        await waitFor(() => cameraMatrix().a > 1.02 && cameraMatrix().a < 1.4, "Camera retreats towards the original graph");
    }
    await waitFor(settled, "Reverse flight settles");
    check(!network.hidden && nodes[1].hasAttribute("aria-current") && frame.contentDocument.activeElement === nodes[1],
        "Back restores the network, selected node and keyboard focus");
    check(anchor.firstElementChild === sourceArt && cameraMatrix().isIdentity
        && sameBox(neighbor, nodes[0].getBoundingClientRect()), "The same SVG and world return to exact identity");
    explorerButton.click();
    check(view() === "explorer" && !explorer.hidden && !detail.hidden && rows[1].hasAttribute("aria-current")
        && heading() === "Two Man Job" && gallery.getAttribute("aria-selected") === "true", "Explorer shares selection and the active tab");
    check(overflowFree(explorer) && overflowFree(detail) && css(get(".projects-workspace")).gridTemplateColumns.split(" ").length === 2,
        "Explorer fits the normal window in two columns");
    check(closeTo(heroPosition().right, scroller.getBoundingClientRect().left),
        "Explorer fits side-by-side detail at the new default width");
    for (const [index, title] of [[3, "A one-second ping window"], [4, "What stays in the chamber?"],
        [5, "Parallax study"], [6, "Pixel grid study"]]) {
        rows[index].click();
        await waitFor(() => get(".project-example strong")?.textContent === title, title);
        const slider = get(".project-example input");
        if (slider) {
            slider.value = slider.max;
            slider.dispatchEvent(new frame.contentWindow.Event("input"));
        }
        if (index === 3) check(output().includes("Timeout · 999 ms"), "Late replies time out");
        if (index === 4) {
            choose("Remove magazine");
            choose("Pull trigger");
            check(output().startsWith("Fired"), "A chambered round survives magazine removal");
            choose("Pull trigger");
            check(output().startsWith("Click"), "No second shot without a magazine");
        }
        if (index === 5) check(output().includes("Skyline 60.0 px"), "Distant layers move more slowly");
        if (index === 6) {
            choose("Object UV");
            check(output().includes("follows the disc"), "UV mode switches grids");
        }
        check(overflowFree(scroller), title + " fits the Explorer pane");
    }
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

    await waitFor(() => get(".project-example")?.textContent.includes("Furniture"), "Concept loads");
    choose("Customize sofa 02");
    choose("Switch default");
    check(output().includes("Charcoal") && output().includes("Blue"), "A sofa override survives a new default");
    // Extend the example for the scroll restoration test.
    const scrollFixture = frame.contentDocument.createElement("div");
    scrollFixture.style.minHeight = "550px";
    get("#projects-panel-2").append(scrollFixture);
    const pinned = heroPosition();
    scroller.scrollTop = 10_000;
    const scroll = scroller.scrollTop;
    check(scroll > 0 && detail.scrollTop === 0 && sameBox(heroPosition(), pinned), "Content scrolls independently of the project visualization");
    rows[2].click();
    development.click();
    gallery.click();
    check(scroller.scrollTop === scroll, "Current project and returning to a tab preserve its scroll position");
    networkButton.click();
    explorerButton.click();
    check(scroller.scrollTop === scroll, "Changing modes preserves detail scroll");
    action("minimize");
    await waitFor(() => panel.hidden, "Projects minimizes");
    launcher.click();
    await waitFor(() => !panel.inert, "Projects restores from launcher");
    check(get(".projects-detail") === detail && heading() === "HANG OUT" && scroller.scrollTop === scroll,
        "Minimize and restore retain the detail and scroll");
    action("maximize");
    await waitFor(() => panel.dataset.fullscreen === "full", "Projects enters camera fullscreen");
    check(heading() === "HANG OUT" && !explorer.hidden && panel.clientWidth > 1000, "Fullscreen uses the same Projects state");
    action("maximize");
    await waitFor(() => !panel.hasAttribute("data-fullscreen"), "Projects exits fullscreen");
    check(scroller.scrollTop === scroll && panel.offsetWidth === 800 && panel.offsetHeight === 512,
        "Fullscreen restore returns to the original detail scroll and size");

    frame.style.width = "390px";
    frame.style.height = "750px";
    await waitFor(() => panel.offsetWidth < 390, "Window resizes to narrow available width");
    check(view() === "explorer" && heading() === "HANG OUT" && overflowFree(detail) && overflowFree(explorer)
        && css(get(".projects-workspace")).gridTemplateColumns.split(" ").length === 1
        && heroPosition().bottom <= scroller.getBoundingClientRect().top + 1,
        "Narrow layout stacks Explorer without losing the chosen view or selection");
    networkButton.click();
    back.click();
    await waitFor(settled, "Narrow Back settles");
    check(nodes[0].getBoundingClientRect().left > get(".projects-hub").getBoundingClientRect().right
        && separate([...nodes, get(".projects-hub")])
        && overflowFree(network), "Network is still available and separates targets at narrow widths");
    frame.style.width = "1200px";
    await tick();
    await tick();
    action("maximize");
    await waitFor(() => panel.dataset.fullscreen === "full"
        && nodes[0].getBoundingClientRect().right < get(".projects-hub").getBoundingClientRect().left,
        "Wider fullscreen content restores wide network layout");
    check(view() === "network" && nodes[2].hasAttribute("aria-current"), "Resize respects explicit choice and selection");
    action("maximize");
    await waitFor(() => !panel.hasAttribute("data-fullscreen"), "Restore after resizing");

    if (!reduced) {
        const symbol = nodes[0].querySelector("svg");
        const signal = get(".projects-signal");
        await waitFor(() => Number(signal.getAttribute("opacity")) > 0.2, "Restrained signal becomes visible", 1000);
        const signalX = signal.getAttribute("cx");
        await tick();
        await tick();
        check(signal.getAttribute("cx") !== signalX, "A single signal travels along a graph connection");
        nodes[0].click();
        await waitFor(() => cameraMatrix().a > 1.1,
            "The forward flight advances before interruption");
        const reversal = symbol.getBoundingClientRect();
        back.click();
        check(!settled() && sameBox(reversal, symbol.getBoundingClientRect()), "Early Back reverses in place without replacing the symbol");
        await waitFor(settled, "Interrupted flight returns to Network");
        check(nodes[0].querySelector("svg") === symbol && cameraMatrix().isIdentity, "Rapid reversal restores the selected node and identity");
        nodes[0].click();
        action("minimize");
        const held = world().style.transform;
        await waitFor(() => panel.hidden, "In-flight minimize hides Projects");
        check(!settled() && world().style.transform === held, "Minimizing pauses the camera pose");
        launcher.click();
        await waitFor(settled, "Restore resumes the flight");
        check(get(".projects-hero svg") === symbol, "Restoring hands off the original symbol");
        back.click();
        await waitFor(settled, "Returns after restore");
        nodes[2].click();
        action("maximize");
        await waitFor(() => settled() && panel.dataset.fullscreen === "full", "Flight and fullscreen finish");
        check(heading() === "HANG OUT" && get(".projects-hero svg") && !panel.inert,
            "A fullscreen resize retargets the in-flight symbol and presents the right project");
        action("maximize");
        await waitFor(() => !panel.hasAttribute("data-fullscreen"), "Fullscreen restores");
        back.click();
        frame.style.width = "440px";
        await waitFor(() => settled() && panel.offsetWidth < 440, "Viewport resize during reverse completes");
        check(nodes[2].querySelector("svg") && !get(".projects-hero svg") && cameraMatrix().isIdentity,
            "Resize during Back restores the artwork without leaving a duplicate");

        nodes[2].focus();
        nodes[2].dispatchEvent(new frame.contentWindow.MouseEvent("click", { detail: 1, bubbles: true }));
        await waitFor(settled, "Pointer forward settles");
        const title = get(".projects-intro h3");
        check(frame.contentDocument.activeElement === title && css(title).outlineStyle === "none",
            "Pointer navigation focuses the heading without an outline");
        back.click();
        await tick();
    }

    action("close");
    await waitFor(() => panel.hidden, "Projects closes");
    launcher.click();
    await waitFor(() => !panel.inert, "Projects reopens");
    await waitFor(settled, "Any paused return settles after reopening");
    check(get(".projects-detail") === detail && nodes[2].hasAttribute("aria-current"),
        "Close and reopen retain session navigation");
    check(!network.querySelector("canvas") && !panel.querySelector(".cloud-gpu-layer")
        && [...panel.querySelectorAll("canvas")].every(canvas => canvas.style.visibility === "hidden"),
        "Network and unrelated detail keep lightweight SVGs and release the inactive showcase renderer");

    // Keep the desktop route while giving the Projects content a compact height.
    frame.style.width = "601px";
    frame.style.height = "300px";
    await load();
    await waitFor(() => get(".projects-app"), "Compact desktop Projects initializes");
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
