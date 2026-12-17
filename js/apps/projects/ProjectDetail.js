import { bindTabs } from "../../ui/tabs.js";
import { textElement, fillMetadata, fillActions, fillOverview, fillSections, fillGallery, fillCredits, unloadProjectVideos } from "./ProjectContent.js";

const tabs = ["Overview", "Development", "Gallery"];

export function createProjectDetail(beforeTabChange, onTabChange) {
    const element = document.createElement("article");
    element.className = "projects-detail";
    element.setAttribute("aria-labelledby", "projects-detail-title");
    element.innerHTML = `
        <div class="projects-detail-layout">
        <div class="projects-hero"><div class="projects-hero-visual" data-visual="hero"></div></div>
        <div class="projects-detail-scroll ui-scroll">
        <div class="projects-detail-body">
            <header class="projects-intro">
                <h3 id="projects-detail-title" tabindex="-1"></h3>
                <p></p>
                <dl class="projects-metadata"></dl>
                <div class="projects-actions"></div>
            </header>
            <div class="ui-tabs" role="tablist" aria-label="Project details">
                ${tabs.map((label, index) => `<button class="ui-tab" type="button" role="tab"
                    id="projects-tab-${index}" aria-controls="projects-panel-${index}"
                    aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">${label}</button>`).join("")}
            </div>
            ${tabs.map((_, index) => `<div class="projects-tab-content" role="tabpanel" tabindex="0"
                id="projects-panel-${index}" aria-labelledby="projects-tab-${index}" ${index ? "hidden" : ""}></div>`).join("")}
        </div></div></div>`;
    bindTabs(element.querySelector('[role="tablist"]'), {
        root: element, beforeSelect: beforeTabChange, onSelect: onTabChange
    });
    const hero = element.querySelector(".projects-hero-visual");
    const scroll = element.querySelector(".projects-detail-scroll");
    const title = element.querySelector("h3");
    title.addEventListener("blur", () => title.classList.remove("projects-pointer-focus"));
    const description = element.querySelector(".projects-intro p");
    const metadata = element.querySelector(".projects-metadata");
    const actions = element.querySelector(".projects-actions");
    const [overview, development, gallery] = element.querySelectorAll('[role="tabpanel"]');

    const mediaTab = element.querySelector("#projects-tab-2");
    let current, expanded;
    function render(project) {
        description.textContent = project.readContent ? "" : project.description;
        fillMetadata(metadata, project);
        fillActions(actions, project);
        overview.replaceChildren();
        fillOverview(overview, project);
        if (!overview.childElementCount && !project.readContent) {
            overview.append(textElement("p", "Project overview coming later."));
        }

        development.replaceChildren();
        fillSections(development, project.systems);
        if (!development.childElementCount && !project.readContent) {
            development.append(textElement("p", "Development notes coming later."));
        }
        fillCredits(development, project);

        const collection = document.createElement("div");
        collection.className = "projects-gallery";
        fillGallery(collection, project.gallery);
        gallery.replaceChildren();
        mediaTab.textContent = project.demo ? "Try it" : "Gallery";
        if (project.demo) gallery.append(project.demo());
        if (collection.childElementCount) gallery.append(collection);
    }

    return {
        element,
        hero, scroll,
        focus(keyboard) {
            title.classList.toggle("projects-pointer-focus", !keyboard);
            title.focus({ preventScroll: true });
        },
        show(project) {
            current = project;
            expanded = false;
            title.textContent = project.title;
            render(project);
        },
        setActive(active) {
            if (!active) {
                unloadProjectVideos(element);
                return;
            }
            if (!current.readContent || expanded) return;
            expanded = true;
            const selected = current;
            selected.readContent().then(content => {
                if (current === selected) render({ ...selected, ...content, readContent: null });
            }).catch(() => {
                if (current === selected) {
                    expanded = false;
                    description.textContent = "Couldn’t load this project. Reopen it to retry.";
                }
            });
        }
    };
}
