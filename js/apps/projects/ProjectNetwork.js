import { applyArtworkPose, mountProjectVisual, svgElement } from "./projectVisuals.js";
import { projectMotion } from "./projectMotionSettings.js";

export function createProjectNetwork(projects, openProject) {
    const element = document.createElement("div");
    element.className = "projects-network";
    const map = document.createElement("div");
    map.className = "projects-map";
    const lines = svgElement("svg", { preserveAspectRatio: "none", "aria-hidden": "true" });
    lines.classList.add("projects-connections");
    const hub = document.createElement("div");
    hub.className = "projects-hub";
    hub.innerHTML = '<span class="projects-symbol"></span><span>Project Index</span>';
    const hubSymbol = hub.firstElementChild;
    mountProjectVisual(hubSymbol, { symbol: "index" }, "hub");
    const signal = svgElement("circle", { r: 1.7, opacity: 0 });
    signal.classList.add("projects-signal");
    map.append(lines, hub);
    element.append(map);

    const nodes = new Map();
    const rows = Math.ceil(projects.length / 2);
    map.style.setProperty("--projects-map-height", `${Math.max(210, rows * 103)}px`);
    map.style.setProperty("--projects-compact-height", `${Math.max(225, projects.length * 82)}px`);
    projects.forEach((project, index) => {
        const columnCount = index % 2 === 0 ? rows : Math.floor(projects.length / 2);
        const x = index % 2 === 0 ? 18 : 82;
        const y = 50 + (Math.floor(index / 2) - (columnCount - 1) / 2) * (86 / rows);
        const compactY = (index + 0.5) * 100 / projects.length;
        const line = svgElement("line", {});
        lines.append(line);

        const button = document.createElement("button");
        button.type = "button";
        button.className = "projects-node";
        button.style.setProperty("--node-x", `${x}%`);
        button.style.setProperty("--node-y", `${y}%`);
        button.style.setProperty("--node-compact-y", `${compactY}%`);
        const symbol = document.createElement("span");
        symbol.className = "projects-symbol";
        const artwork = mountProjectVisual(symbol, project, "node");
        const label = document.createElement("span");
        label.textContent = project.title;
        button.append(symbol, label);
        button.addEventListener("click", event => openProject(project, event.detail === 0));
        nodes.set(project.id, {
            button, symbol, artwork, line, index,
            baseX: 0, baseY: 0, dx: 0, dy: 0, x: 0, y: 0,
            angle: 0, scale: 1, brightness: 1, highlight: 0
        });
        map.append(button);
    });
    lines.append(signal);

    const links = [...nodes.values()];
    let time = 0;
    let hubX = 0;
    let hubY = 0;
    let measured = false;
    let wasReduced = false;
    let amplitude = projectMotion.floatAmplitude;
    const observer = new ResizeObserver(measure);
    observer.observe(map);
    observer.observe(hubSymbol);
    for (const node of links) observer.observe(node.symbol);

    function measure() {
        if (!map.offsetWidth || !map.offsetHeight) return;
        const bounds = map.getBoundingClientRect();
        const sx = map.offsetWidth / bounds.width;
        const sy = map.offsetHeight / bounds.height;
        const hubRect = hubSymbol.getBoundingClientRect();
        hubX = (hubRect.left + hubRect.width * 0.5 - bounds.left) * sx;
        hubY = (hubRect.top + hubRect.height * 0.5 - bounds.top) * sy;
        amplitude = map.clientWidth <= 460 ? projectMotion.compactFloatAmplitude : projectMotion.floatAmplitude;
        lines.setAttribute("viewBox", `0 0 ${map.offsetWidth} ${map.offsetHeight}`);
        for (const node of links) {
            const rect = node.symbol.getBoundingClientRect();
            node.baseX = (rect.left + rect.width * 0.5 - bounds.left) * sx - node.dx;
            node.baseY = (rect.top + rect.height * 0.5 - bounds.top) * sy - node.dy;
            node.line.setAttribute("x1", hubX);
            node.line.setAttribute("y1", hubY);
        }
        measured = true;
        renderLinks();
    }

    function renderLinks() {
        for (const node of links) {
            node.x = node.baseX + node.dx;
            node.y = node.baseY + node.dy;
            node.line.setAttribute("x2", node.x);
            node.line.setAttribute("y2", node.y);
        }
    }

    function update(dt, reduced) {
        if (!measured) return;
        if (!reduced) time += dt;
        const blend = 1 - Math.exp(-dt * projectMotion.highlightSpeed);
        for (const node of links) {
            const highlighted = node.button.matches(":hover, :focus-visible") ? 1 : 0;
            node.line.classList.toggle("is-highlighted", highlighted === 1);
            if (reduced && wasReduced) continue;
            node.highlight += (highlighted - node.highlight) * blend;
            const phase = time * Math.PI * 2 / (projectMotion.floatPeriod + node.index * 0.74) + node.index * 2.1;
            node.dx = reduced ? 0 : Math.sin(phase) * amplitude * 0.65;
            node.dy = reduced ? 0 : Math.cos(phase * 1.12) * amplitude;
            node.angle = reduced ? 0 : Math.sin(phase * 0.71) * projectMotion.spinDegrees;
            node.scale = reduced ? 1 : 1 + Math.cos(phase * 0.92) * projectMotion.breathing
                + node.highlight * projectMotion.highlightScale;
            node.brightness = reduced ? 1 : 1 + node.highlight * 0.32;
            node.symbol.style.translate = `${node.dx}px ${node.dy}px`;
            applyArtworkPose(node.artwork, node);
        }
        if (!reduced || !wasReduced) renderLinks();
        if (reduced && wasReduced) return;
        wasReduced = reduced;
        const cycle = Math.floor(time / projectMotion.signalInterval);
        const signalProgress = (time % projectMotion.signalInterval - 1) / projectMotion.signalDuration;
        if (reduced || signalProgress <= 0 || signalProgress >= 1 || !links.length) {
            signal.setAttribute("opacity", 0);
        } else {
            const node = links[cycle % links.length];
            signal.setAttribute("opacity", Math.sin(Math.PI * signalProgress) * 0.74);
            signal.setAttribute("cx", hubX + (node.x - hubX) * signalProgress);
            signal.setAttribute("cy", hubY + (node.y - hubY) * signalProgress);
        }
    }

    return {
        element, nodes, update,
        trackLink(node, workspace, bounds) {
            const mapRect = map.getBoundingClientRect();
            if (!mapRect.width || !mapRect.height) return null;
            const sx = workspace.offsetWidth / bounds.width;
            const sy = workspace.offsetHeight / bounds.height;
            const left = (mapRect.left - bounds.left) * sx;
            const top = (mapRect.top - bounds.top) * sy;
            const toMapX = map.offsetWidth / (mapRect.width * sx);
            const toMapY = map.offsetHeight / (mapRect.height * sy);
            return (x, y) => {
                node.line.setAttribute("x2", (x - left) * toMapX);
                node.line.setAttribute("y2", (y - top) * toMapY);
            };
        },
        select(id) {
            for (const [key, { button, line }] of nodes) {
                if (key === id) button.setAttribute("aria-current", "true");
                else button.removeAttribute("aria-current");
                line.classList.toggle("is-selected", key === id);
            }
        },
        focus(id) { nodes.get(id)?.button.focus({ preventScroll: true }); }
    };
}
