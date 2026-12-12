import { mountProjectVisual, svgElement } from "./projectVisuals.js";

export function createProjectNetwork(projects, openProject) {
    const element = document.createElement("div");
    element.className = "projects-network";
    const map = document.createElement("div");
    map.className = "projects-map";
    const lines = svgElement("svg", {
        viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true"
    });
    lines.classList.add("projects-connections");
    const hub = document.createElement("div");
    hub.className = "projects-hub";
    hub.innerHTML = '<span class="projects-symbol"></span><span>Project Index</span>';
    mountProjectVisual(hub.firstElementChild, { symbol: "index" }, "hub");
    map.append(lines, hub);
    element.append(map);

    const nodes = new Map();
    const rowCount = Math.ceil(projects.length / 2);
    map.style.setProperty("--projects-map-height", `${Math.max(210, rowCount * 94)}px`);
    map.style.setProperty("--projects-compact-height", `${Math.max(210, projects.length * 72)}px`);
    projects.forEach((project, index) => {
        const x = index % 2 === 0 ? 18 : 82;
        const columnCount = index % 2 === 0 ? rowCount : Math.floor(projects.length / 2);
        const row = Math.floor(index / 2);
        const y = 50 + (row - (columnCount - 1) / 2) * (86 / rowCount);
        const compactY = (index + 0.5) * 100 / projects.length;
        const wideLine = svgElement("line", { x1: 50, y1: 50, x2: x, y2: y });
        const compactLine = svgElement("line", { x1: 22, y1: 50, x2: 70, y2: compactY });
        wideLine.classList.add("projects-wide-line");
        compactLine.classList.add("projects-compact-line");
        lines.append(wideLine, compactLine);

        const button = document.createElement("button");
        button.type = "button";
        button.className = "projects-node";
        button.style.setProperty("--node-x", `${x}%`);
        button.style.setProperty("--node-y", `${y}%`);
        button.style.setProperty("--node-compact-y", `${compactY}%`);
        const symbol = document.createElement("span");
        symbol.className = "projects-symbol";
        mountProjectVisual(symbol, project, "node");
        const label = document.createElement("span");
        label.textContent = project.title;
        button.append(symbol, label);
        button.addEventListener("click", () => openProject(project));
        for (const [enter, leave] of [["pointerenter", "pointerleave"], ["focus", "blur"]]) {
            button.addEventListener(enter, () => highlight());
            button.addEventListener(leave, () => highlight());
        }
        function highlight() {
            const highlighted = button.matches(":hover, :focus-visible");
            wideLine.classList.toggle("is-highlighted", highlighted);
            compactLine.classList.toggle("is-highlighted", highlighted);
        }
        nodes.set(project.id, { button, wideLine, compactLine });
        map.append(button);
    });

    return {
        element,
        select(id) {
            for (const [key, { button, wideLine, compactLine }] of nodes) {
                if (key === id) button.setAttribute("aria-current", "true");
                else button.removeAttribute("aria-current");
                wideLine.classList.toggle("is-selected", key === id);
                compactLine.classList.toggle("is-selected", key === id);
            }
        },
        focus(id) { nodes.get(id)?.button.focus(); }
    };
}
