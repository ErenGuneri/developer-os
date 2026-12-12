import { projects } from "./projectData.js";
import { createProjectNetwork } from "./ProjectNetwork.js";
import { createProjectExplorer } from "./ProjectExplorer.js";
import { createProjectDetail } from "./ProjectDetail.js";
import { createViewIcon } from "./projectVisuals.js";

export function createProjectsApplication() {
    const element = document.createElement("div");
    element.className = "application-ui projects-app";
    element.innerHTML = `
        <header class="projects-header">
            <div class="projects-heading"><h2>Projects</h2><p>Project Database</p></div>
            <div class="projects-view-selector" role="group" aria-label="Project view"></div>
            <button type="button" class="ui-button ui-button-text projects-back" hidden>
                <span aria-hidden="true">‹</span> Back to Network
            </button>
        </header>
        <div class="projects-workspace"></div>`;
    const selector = element.querySelector(".projects-view-selector");
    const workspace = element.querySelector(".projects-workspace");
    const back = element.querySelector(".projects-back");
    const state = {
        view: "network", selected: projects[0], tab: 0, networkDetail: false, explicitView: false
    };
    const scrollPositions = new Map();
    const detail = createProjectDetail(index => {
        if (state.tab !== index) saveScroll();
    }, index => {
        if (state.tab === index) return;
        state.tab = index;
        restoreScroll();
    });
    const network = createProjectNetwork(projects, project => {
        state.networkDetail = true;
        selectProject(project);
        detail.focus();
    });
    const explorer = createProjectExplorer(projects, selectProject);
    workspace.append(network.element, explorer.element, detail.element);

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
        saveScroll();
        state.networkDetail = false;
        renderNavigation();
        network.focus(state.selected.id);
    });

    function scrollKey() { return `${state.selected.id}/${state.tab}`; }
    function saveScroll() {
        if (detail.element.clientHeight) scrollPositions.set(scrollKey(), detail.element.scrollTop);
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
        if (state.selected !== project) {
            state.selected = project;
            detail.show(project);
        }
        renderNavigation();
        restoreScroll();
    }

    function renderNavigation() {
        const inNetwork = state.view === "network";
        element.dataset.projectsView = state.view;
        for (const [view, button] of viewButtons) button.setAttribute("aria-pressed", String(state.view === view));
        network.element.hidden = !inNetwork || state.networkDetail;
        explorer.element.hidden = inNetwork;
        detail.element.hidden = inNetwork && !state.networkDetail;
        back.hidden = !inNetwork || !state.networkDetail;
        network.select(state.selected.id);
        explorer.select(state.selected.id);
    }

    detail.show(state.selected);
    renderNavigation();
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
