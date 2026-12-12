import { mountProjectVisual } from "./projectVisuals.js";

export function createProjectExplorer(projects, selectProject) {
    const element = document.createElement("nav");
    element.className = "projects-explorer ui-scroll";
    element.setAttribute("aria-label", "Project list");
    const list = document.createElement("ul");
    element.append(list);
    const rows = new Map();
    for (const project of projects) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "projects-row";
        const symbol = document.createElement("span");
        symbol.className = "projects-symbol";
        mountProjectVisual(symbol, project, "row");
        const body = document.createElement("span");
        const title = document.createElement("strong");
        title.textContent = project.title;
        body.append(title);
        const metadata = [project.category, project.status].filter(Boolean).join(" · ");
        if (metadata) {
            const label = document.createElement("small");
            label.textContent = metadata;
            body.append(label);
        }
        button.append(symbol, body);
        button.addEventListener("click", () => selectProject(project));
        rows.set(project.id, button);
        item.append(button);
        list.append(item);
    }
    return {
        element,
        select(id) {
            for (const [key, button] of rows) {
                if (key === id) button.setAttribute("aria-current", "true");
                else button.removeAttribute("aria-current");
            }
        }
    };
}
