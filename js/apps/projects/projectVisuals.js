import { spaceOdysseyArtwork } from "./spaceOdysseyArtwork.js";
const svgNamespace = "http://www.w3.org/2000/svg";
const patterns = {
    index: (x, y, r) => Math.abs(r - 9) < 0.64 || Math.abs(x) + Math.abs(y) === 5
        || (Math.abs(x) < 2 && Math.abs(y) < 2),
    orbit: (x, y, r) => Math.abs(r - 8.6) < 0.72 || Math.abs(r - 4.1) < 0.52
        || (Math.abs(y - x * 0.75) < 0.7 && r < 10),
    pair: (x, y) => Math.min(
        Math.abs(Math.abs(x + 4) + Math.abs(y) * 0.8 - 5),
        Math.abs(Math.abs(x - 4) + Math.abs(y) * 0.8 - 5)
    ) < 0.55 || (Math.abs(y) < 1.2 && Math.abs(x) < 4),
    server: (x, y) => Math.abs(y) <= 8 && Math.abs(x) <= 8 &&
        (Math.abs(y) % 6 === 2 || Math.abs(x) === 8 || (y % 6 === 0 && (x === -6 || x === -4 || x > 3))),
    headset: (x, y) => Math.abs(Math.hypot(Math.max(0, Math.abs(x) - 6),
        Math.max(0, Math.abs(y) - 2)) - 3) < 0.55 && (y < 0 || Math.abs(x) >= 3)
        || (Math.abs(x) <= 3 && y === Math.abs(x) + 2) || (Math.abs(x) === 5 && Math.abs(y) < 2)
        || (Math.abs(x) < 6 && y === -7),
    train: (x, y) => Math.abs(x) <= 6 && (y === -9 || y === 6 ||
        (Math.abs(x) === 6 && y >= -8 && y <= 5) || (Math.abs(x) <= 4 && (y === -5 || y === 0)) ||
        (Math.abs(x) === 4 && y >= -4 && y <= 3) || (Math.abs(x) === 3 && y === 3))
        || (y > 6 && Math.abs(x) === y - 3),
    wave: (x, y) => Math.abs(x) <= 9 && Math.abs(y - Math.round(Math.sin(x * 0.39) * 3)) <= 6
        && (y - Math.round(Math.sin(x * 0.39) * 3)) % 3 === 0,
    lattice: (x, y) => Math.abs(Math.abs(x) + Math.abs(y) - 9) < 0.6
        || (Math.abs(x) + Math.abs(y) < 9 && (x % 3 === 0 || y % 3 === 0) && (x + y) % 2 === 0)
};

export function svgElement(name, attributes) {
    const element = document.createElementNS(svgNamespace, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
}

// The standalone artwork can move between hosts without changing particle identities.
export function mountProjectVisual(host, project, kind) {
    const pattern = patterns[project.symbol] ?? patterns.index;
    const artwork = svgElement("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false" });
    artwork.classList.add("projects-artwork");
    if(project.visual?.artwork2D==="lumiraptor") {
        for(const [cx,cy,accent] of spaceOdysseyArtwork) {
            const r=accent?0.2:0.16,dot=svgElement("circle",{cx,cy,r,opacity:0.9,fill:accent?"#ff9500":"#2585ff"});
            dot.style.setProperty("--project-dot-radius",`${r}px`);artwork.append(dot);
        }
        host.dataset.visual=kind;host.replaceChildren(artwork);return artwork;
    }
    for (let y = -10; y <= 10; y++) {
        for (let x = -10; x <= 10; x++) {
            const radius = Math.hypot(x, y);
            if (pattern(x, y, radius)) {
                const size = (x + y) % 3 === 0 ? 0.35 : 0.29;
                const dot = svgElement("circle", {
                    cx: x + 12, cy: y + 12, r: size, opacity: (x - y) % 4 === 0 ? 0.65 : 0.96
                });
                dot.style.setProperty("--project-dot-radius", `${size}px`);
                artwork.append(dot);
            }
        }
    }
    host.dataset.visual = kind;
    host.replaceChildren(artwork);
    return artwork;
}

export function applyArtworkPose(artwork, { angle, scale, brightness }) {
    artwork.style.rotate = `${angle}deg`;
    artwork.style.scale = scale;
    artwork.style.filter = brightness === 1 ? "" : `brightness(${brightness})`;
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
