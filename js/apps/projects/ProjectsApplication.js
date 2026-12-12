import { projects } from "./projectData.js";
import { createProjectNetwork } from "./ProjectNetwork.js";
import { createProjectExplorer } from "./ProjectExplorer.js";
import { createProjectDetail } from "./ProjectDetail.js";
import { createViewIcon } from "./projectVisuals.js";
import { ProjectSpatialTransition } from "./ProjectSpatialTransition.js";

const updates = new WeakMap();

export function updateProjectsApplication(content, dt) {
    updates.get(content)?.(dt);
}

export function createProjectsApplication() {
    const element = document.createElement("div");
    element.className = "application-ui projects-app";
    element.innerHTML = `
        <header class="projects-header">
            <div class="projects-heading"><h2>Projects</h2><p>Project Database</p></div>
            <div class="projects-view-selector" role="group" aria-label="Project view"></div>
            <div class="projects-back-slot">
                <button type="button" class="ui-button ui-button-text projects-back" aria-label="Back to Network"
                    title="Back to Network" hidden><span aria-hidden="true">‹</span><span>Back to Network</span></button>
            </div>
        </header>
        <div class="projects-workspace"></div>`;
    const selector = element.querySelector(".projects-view-selector");
    const workspace = element.querySelector(".projects-workspace");
    const back = element.querySelector(".projects-back");
    const state = {
        view: "network", selected: projects[0], tab: 0, networkDetail: false, explicitView: false
    };
    const scrollPositions = new Map();
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let keyboardNavigation = false;
    const detail = createProjectDetail(index => {
        if (state.tab !== index) saveScroll();
    }, index => {
        if (state.tab === index) return;
        state.tab = index;
        restoreScroll();
    });
    const network = createProjectNetwork(projects, openProject);
    const explorer = createProjectExplorer(projects, selectProject);
    workspace.append(network.element, explorer.element, detail.element);
    const flight = new ProjectSpatialTransition(workspace, detail, {
        trackLink: network.trackLink,
        onFinish: finishFlight
    });
    network.element.addEventListener("scroll", () => {
        if (flight.active && !state.networkDetail) flight.retarget();
    }, { passive: true });

    const viewButtons = new Map();
    for (const [view, label] of [["network", "Network"], ["explorer", "Explorer"]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ui-button projects-view";
        button.append(createViewIcon(view), label);
        button.addEventListener("click", () => {
            state.explicitView = true;
            setView(view);
        });
        viewButtons.set(view, button);
        selector.append(button);
    }

    back.addEventListener("click", () => {
        if (!state.networkDetail) return;
        if (!flight.active) saveScroll();
        state.networkDetail = false;
        navigate(false);
    });

    function scrollKey() { return `${state.selected.id}/${state.tab}`; }
    function saveScroll() {
        if (!flight.active && detail.element.clientHeight) scrollPositions.set(scrollKey(), detail.element.scrollTop);
    }
    function restoreScroll() { detail.element.scrollTop = scrollPositions.get(scrollKey()) ?? 0; }

    function setView(view) {
        if (state.view === view) return;
        saveScroll();
        state.view = view;
        renderNavigation();
        restoreScroll();
    }

    function selectProject(project) {
        saveScroll();
        setProject(project);
        renderNavigation();
        restoreScroll();
    }

    function setProject(project) {
        if (state.selected === project) return;
        state.selected = project;
        detail.show(project);
    }

    function openProject(project, keyboard) {
        if (flight.active || state.view !== "network" || state.networkDetail) return;
        keyboardNavigation = keyboard;
        setProject(project);
        state.networkDetail = true;
        navigate(true);
    }

    function navigate(forward) {
        if (reducedMotion.matches) {
            finishFlight(forward, true);
            return;
        }
        workspace.classList.add("is-flying");
        network.element.hidden = false;
        detail.element.hidden = false;
        back.hidden = false;
        network.select(state.selected.id);
        // Keep focus in the stable header while the two overlapping surfaces are inert.
        const active = document.activeElement;
        if (network.element.contains(active) || detail.element.contains(active)
            || active === element.closest(".window-preview")) back.focus({ preventScroll: true });
        network.element.inert = detail.element.inert = true;
        if (!flight.active && forward) detail.element.scrollTop = 0;
        if (!flight.start(network.nodes.get(state.selected.id), forward, scrollPositions.get(scrollKey()) ?? 0)) {
            finishFlight(forward);
        }
    }

    function finishFlight(forward, immediate = false) {
        const active = document.activeElement;
        const keepFocus = immediate || active === back || active === element.closest(".window-preview");
        renderNavigation();
        if (forward) restoreScroll();
        if (keepFocus) {
            if (forward) detail.focus(keyboardNavigation);
            else network.focus(state.selected.id);
        }
    }

    function renderNavigation() {
        const inNetwork = state.view === "network";
        const showDetail = !inNetwork || state.networkDetail;
        flight.place(network.nodes.get(state.selected.id), showDetail);
        workspace.classList.remove("is-flying");
        network.element.inert = detail.element.inert = false;
        element.dataset.projectsView = state.view;
        for (const [view, button] of viewButtons) button.setAttribute("aria-pressed", String(state.view === view));
        network.element.hidden = !inNetwork || state.networkDetail;
        explorer.element.hidden = inNetwork;
        detail.element.hidden = !showDetail;
        back.hidden = !inNetwork || !state.networkDetail;
        network.select(state.selected.id);
        explorer.select(state.selected.id);
    }

    detail.show(state.selected);
    renderNavigation();
    updates.set(element, dt => {
        if (flight.active) flight.update(dt, reducedMotion.matches);
        else if (!network.element.hidden) network.update(dt, reducedMotion.matches);
    });
    // The desktop creates content while its window is hidden. Read only the first usable size.
    const initialSize = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        if (!width || !height) return;
        initialSize.disconnect();
        if (!state.explicitView && (width < 440 || height < 255)) setView("explorer");
    });
    initialSize.observe(element);
    return element;
}
