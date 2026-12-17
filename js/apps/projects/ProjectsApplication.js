import { hasStaticShowcase, projects } from "./projectData.js";
import { createProjectNetwork } from "./ProjectNetwork.js";
import { createProjectExplorer } from "./ProjectExplorer.js";
import { createProjectDetail } from "./ProjectDetail.js";
import { createViewIcon } from "./projectVisuals.js";
import { ProjectNetworkCamera } from "./ProjectNetworkCamera.js";
import { CreatureShowcase } from "./CreatureShowcase.js";

const updates = new WeakMap();
export const projectsInstances = new WeakMap();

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
        if (index && !scrollPositions.has(scrollKey())) {
            const tabs = detail.scroll.querySelector('[role="tablist"]');
            detail.scroll.scrollTop = tabs.getBoundingClientRect().top - detail.scroll.getBoundingClientRect().top - 8;
        }
    });
    const network = createProjectNetwork(projects, openProject);
    const explorer = createProjectExplorer(projects, selectProject);
    workspace.append(network.element, explorer.element, detail.element);
    const camera = new ProjectNetworkCamera(workspace, network, detail, finishNavigation);
    const showcase = new CreatureShowcase(detail.hero.parentElement);
    let staticShowcase, staticPending;
    projectsInstances.set(element,{state,detail,network,explorer,camera,showcase});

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
        if (!camera.active) saveScroll();
        workspace.classList.add("is-artwork-moving");
        const finish = () => {workspace.classList.remove("is-artwork-moving");state.networkDetail = false;navigate(false);};
        const active = hasStaticShowcase(state.selected) ? staticShowcase : showcase;
        if (active) active.returnToNetwork(finish);
        else finish();
    });

    function scrollKey() { return `${state.selected.id}/${state.tab}`; }
    function saveScroll() {
        if (!camera.active && detail.scroll.clientHeight) scrollPositions.set(scrollKey(), detail.scroll.scrollTop);
    }
    function restoreScroll() { detail.scroll.scrollTop = scrollPositions.get(scrollKey()) ?? 0; }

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
        staticShowcase?.dispose();
        staticShowcase = staticPending = null;
        state.selected = project;
        detail.show(project);
    }

    function openProject(project, keyboard) {
        if (camera.active || state.view !== "network" || state.networkDetail) return;
        keyboardNavigation = keyboard;
        setProject(project);
        state.networkDetail = true;
        navigate(true);
    }

    function navigate(forward) {
        if(forward&&state.selected.visual.showcase==="creatures")showcase.prepare();
        if (forward && hasStaticShowcase(state.selected)) prepareStatic();
        if (reducedMotion.matches) {
            finishNavigation(forward, true);
            return;
        }
        workspace.classList.add("is-camera-moving");
        network.element.hidden = false;
        detail.element.hidden = false;
        back.hidden = false;
        network.select(state.selected.id);
        // Keep focus in the stable header while the two overlapping surfaces are inert.
        const active = document.activeElement;
        if (network.element.contains(active) || detail.element.contains(active)
            || active === element.closest(".window-preview")) back.focus({ preventScroll: true });
        network.element.inert = detail.element.inert = true;
        if (!camera.active && forward) restoreScroll();
        if (!camera.start(network.nodes.get(state.selected.id), forward)) {
            finishNavigation(forward);
        }
    }

    async function prepareStatic() {
        const project = state.selected;
        if (staticShowcase || staticPending === project) return;
        staticPending = project;
        try {
            const { StaticShowcase } = await import("./StaticShowcase.js");
            if (state.selected !== project || (state.view === "network" && !state.networkDetail)) return;
            staticShowcase = new StaticShowcase(detail.hero.parentElement, project);
            if (camera.active) staticShowcase.prepare();
            else staticShowcase.context(project, true, network.nodes.get(project.id).artwork);
        } catch {
            // The project symbol remains available if the optional adapter cannot start.
        } finally {
            if (staticPending === project) staticPending = null;
        }
    }

    function finishNavigation(forward, immediate = false) {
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
        camera.place(network.nodes.get(state.selected.id), showDetail);
        workspace.classList.remove("is-camera-moving");
        workspace.classList.remove("is-artwork-moving");
        network.element.inert = detail.element.inert = false;
        element.dataset.projectsView = state.view;
        for (const [view, button] of viewButtons) button.setAttribute("aria-pressed", String(state.view === view));
        network.element.hidden = !inNetwork || state.networkDetail;
        explorer.element.hidden = inNetwork;
        detail.element.hidden = !showDetail;
        detail.setActive(showDetail);
        back.hidden = !inNetwork || !state.networkDetail;
        network.select(state.selected.id);
        explorer.select(state.selected.id);
        const artwork = network.nodes.get(state.selected.id).artwork;
        showcase.context(state.selected,showDetail,artwork);
        if (staticShowcase) staticShowcase.context(state.selected, showDetail, artwork);
        else if (showDetail && hasStaticShowcase(state.selected)) prepareStatic();
    }

    detail.show(state.selected);
    renderNavigation();
    updates.set(element, dt => {
        if (camera.active) camera.update(dt, reducedMotion.matches);
        else if (!network.element.hidden) network.update(dt, reducedMotion.matches);
        showcase.update(dt);
        staticShowcase?.update(dt);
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
