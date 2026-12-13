import { bindTabs } from "../../ui/tabs.js";

const tabs = ["Overview", "Development", "Gallery"];

function textElement(tag, value, className) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = value;
    return element;
}

function webUrl(value, base) {
    try {
        const url = new URL(value, base);
        return ["https:", "http:"].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

function createMedia(entry) {
    const src = entry.src && webUrl(entry.src, document.baseURI);
    if (!src || !["video", "image"].includes(entry.kind)) return null;
    const figure = document.createElement("figure");
    const asset = document.createElement(entry.kind === "video" ? "video" : "img");
    if (entry.kind === "video") {
        asset.controls = true;
        asset.preload = "none";
        const poster = entry.poster && webUrl(entry.poster, document.baseURI);
        if (poster) asset.poster = poster;
        asset.setAttribute("aria-label", entry.alt || entry.caption || "Project video");
    } else {
        asset.loading = "lazy";
        asset.alt = entry.alt ?? "";
    }
    asset.src = src;
    figure.append(asset);
    if (entry.caption) figure.append(textElement("figcaption", entry.caption));
    return figure;
}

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

    return {
        element,
        hero, scroll,
        focus(keyboard) {
            title.classList.toggle("projects-pointer-focus", !keyboard);
            title.focus({ preventScroll: true });
        },
        show(project) {
            title.textContent = project.title;
            description.textContent = project.description;

            metadata.replaceChildren();
            const fields = [
                ["Category", project.category], ["Status", project.status], ["Role", project.role],
                ["Technologies & skills", project.technologies.join(", ")]
            ];
            for (const [label, value] of fields) {
                if (value) metadata.append(textElement("dt", label), textElement("dd", value));
            }
            metadata.hidden = metadata.childElementCount === 0;

            actions.replaceChildren();
            for (const { label, url } of project.links) {
                const href = webUrl(url);
                if (!href) continue;
                const link = textElement("a", label, "ui-button");
                link.href = href;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                actions.append(link);
            }
            actions.hidden = actions.childElementCount === 0;

            overview.replaceChildren(textElement("p", project.overview ?? "Project overview coming later."));
            development.replaceChildren();
            for (const system of project.systems) {
                const section = document.createElement("section");
                section.append(textElement("h4", system.title), textElement("p", system.description));
                for (const entry of system.media ?? []) {
                    const media = createMedia(entry);
                    if (media) section.append(media);
                }
                development.append(section);
            }
            if (!development.childElementCount) development.append(textElement("p", "Development notes coming later."));
            if(project.credits?.length) {
                const section=document.createElement("section");section.className="projects-credits";
                section.append(textElement("h4","Creature credits"));
                for(const credit of project.credits) {
                    const paragraph=textElement("p",credit.text);
                    for(const entry of credit.links??[]) {
                        const href=webUrl(entry.url);if(!href)continue;
                        const link=textElement("a",entry.label);link.href=href;link.target="_blank";link.rel="noopener noreferrer";
                        paragraph.append(document.createTextNode(" · "),link);
                    }
                    section.append(paragraph);
                }
                development.append(section);
            }

            const collection = document.createElement("div");
            collection.className = "projects-gallery";
            for (const entry of project.gallery) {
                const media = createMedia(entry);
                if (media) collection.append(media);
            }
            gallery.replaceChildren(collection.childElementCount ? collection : textElement("p", "No project media available yet."));
        }
    };
}
