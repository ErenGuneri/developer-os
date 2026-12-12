const svgNamespace = "http://www.w3.org/2000/svg";
const patterns = {
    index: ["..X..", ".XXX.", "XXXXX", ".XXX.", "..X.."],
    orbit: ["..XXX..", ".X...X.", "X...X.X", "X..X..X", "X.X...X", ".X...X.", "..XXX.."],
    pair: ["XX...XX", "X.X.X.X", ".X.X.X.", "..X.X..", ".X.X.X.", "X.X.X.X", "XX...XX"],
    lattice: ["X..X..X", ".X.X.X.", "..XXX..", "XXXXXXX", "..XXX..", ".X.X.X.", "X..X..X"]
};

export function svgElement(name, attributes) {
    const element = document.createElementNS(svgNamespace, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
}

// Mount boundary for a later local visualization. Current symbols are static and decorative.
export function mountProjectVisual(host, project, kind) {
    const pattern = patterns[project.symbol] ?? patterns.index;
    const artwork = svgElement("svg", { viewBox: "0 0 42 42", "aria-hidden": "true" });
    const offset = (pattern.length - 1) * 2.5;
    pattern.forEach((row, y) => Array.from(row).forEach((cell, x) => {
        if (cell === "X") artwork.append(svgElement("circle", {
            cx: 21 - offset + x * 5, cy: 21 - offset + y * 5, r: kind === "hero" ? 0.65 : 0.95
        }));
    }));
    host.dataset.visual = kind;
    host.replaceChildren(artwork);
}

export function createViewIcon(mode) {
    const icon = svgElement("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" });
    icon.append(svgElement("path", {
        d: mode === "network" ? "M8 8 4 4m4 4 4-4M8 8v5M3 3h2v2H3zm8 0h2v2h-2zm-4 9h2v2H7z"
            : "M6 4h7M6 8h7m-7 4h7M2.5 4h1m-1 4h1m-1 4h1",
        fill: "none", stroke: "currentColor", "stroke-width": "1.25"
    }));
    return icon;
}
