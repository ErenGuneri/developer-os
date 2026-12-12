// Renderer-neutral, normalized 2D points with an explicit artwork aspect ratio.
// A future projection source can emit the same representation.
export function validateShape(shape) {
    if (!shape || !Number.isFinite(shape.aspect) || shape.aspect <= 0 || shape.aspect > 1000 ||
        !Array.isArray(shape.points) || shape.points.length > 100000 || !shape.points.every(p =>
            [p.x, p.y].every(v => Number.isFinite(v) && v >= 0 && v <= 1) &&
            [p.opacity ?? 1, p.brightness ?? 1].every(v => Number.isFinite(v) && v >= 0 && v <= 1))) {
        throw new RangeError("Use normalized points, an aspect ratio and 0–1 appearance values.");
    }
    return shape;
}

export function proceduralShape(name, count = 1600) {
    if (!["circle", "diamond", "hexagon"].includes(name) || !Number.isInteger(count) || count < 8 || count > 20000) throw new RangeError("Invalid procedural symbol.");
    const points = [];
    for (let i = 0; i < count; i++) {
        const angle = i / count * Math.PI * 2;
        let radius = 0.4;
        if (name === "diamond") radius /= Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle));
        if (name === "hexagon") radius *= Math.cos(Math.PI / 6) / Math.cos((angle + Math.PI / 6) % (Math.PI / 3) - Math.PI / 6);
        // Three fine parallel contours, rather than a permanent grid.
        radius *= 0.94 + (i % 3) * 0.03;
        points.push({ x: 0.5 + Math.cos(angle) * radius, y: 0.5 + Math.sin(angle) * radius });
    }
    return { aspect: 1, points };
}

export function sampleLocalImage(image, { samples = 5000, mode = "silhouette", threshold = 0.08 } = {}) {
    const width = image.naturalWidth ?? image.width, height = image.naturalHeight ?? image.height;
    if (![width, height].every(v => Number.isFinite(v) && v > 0 && v <= 8192) || width * height > 16777216 ||
        !Number.isInteger(samples) || samples < 8 || samples > 50000 || !["silhouette", "ink", "luminance"].includes(mode) ||
        !Number.isFinite(threshold) || threshold < 0 || threshold > 1) throw new RangeError("Invalid image sampling parameters.");
    const aspect = width / height, columns = Math.max(2, Math.min(512, Math.ceil(Math.sqrt(samples * aspect))));
    const rows = Math.max(2, Math.min(512, Math.ceil(columns / aspect)));
    const canvas = document.createElement("canvas"); canvas.width = columns; canvas.height = rows;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, columns, rows);
    const data = ctx.getImageData(0, 0, columns, rows).data, points = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
        const i = (y * columns + x) * 4, alpha = data[i + 3] / 255;
        const luminance = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        const value = mode === "ink" ? 1 - luminance : luminance;
        if (alpha <= threshold || (mode !== "silhouette" && value <= threshold)) continue;
        points.push({ x: x / (columns - 1), y: y / (rows - 1), opacity: alpha,
            brightness: mode === "silhouette" ? 1 : 0.15 + value * 0.85 });
    }
    canvas.width = canvas.height = 0;
    return { aspect, points };
}

function safeSvg(text) {
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new TypeError("SVG document entities are unsupported.");
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const allowed = new Set(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "linearGradient", "radialGradient", "stop", "clipPath", "mask", "title", "desc"]);
    if (doc.querySelector("parsererror") || doc.documentElement.localName !== "svg") throw new TypeError("Invalid SVG.");
    for (const element of doc.querySelectorAll("*")) {
        if (!allowed.has(element.localName)) throw new TypeError("SVG must contain static local artwork only.");
        for (const attribute of element.attributes) {
            if (/^on/i.test(attribute.name) || /href$/i.test(attribute.name) && !attribute.value.startsWith("#") ||
                /@import|expression\(|url\(\s*["']?(?!#)/i.test(attribute.value)) throw new TypeError("External or active SVG content is unsupported.");
        }
    }
    const box = doc.documentElement.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
    if (box?.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0) {
        doc.documentElement.setAttribute("width", box[2]); doc.documentElement.setAttribute("height", box[3]);
    }
    return new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" });
}

export async function loadLocalShape(source, options = {}, signal) {
    let blob = source;
    if (!(source instanceof Blob)) {
        const url = new URL(source, document.baseURI);
        if (url.origin !== location.origin || !["http:", "https:"].includes(url.protocol)) throw new TypeError("Use local files or same-origin assets.");
        const response = await fetch(url, { signal, credentials: "same-origin", redirect: "error" });
        if (!response.ok) throw new Error(`Image unavailable (${response.status}).`);
        blob = await response.blob();
    }
    const mime = blob.type.split(";")[0].trim();
    if (blob.size > 8 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(mime)) throw new TypeError("Use PNG, JPEG, WebP or static SVG up to 8 MB.");
    if (mime === "image/svg+xml") blob = safeSvg(await blob.text());
    const url = URL.createObjectURL(blob), image = new Image();
    try {
        if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
        image.src = url; await image.decode();
        if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
        return sampleLocalImage(image, options);
    } finally { image.src = ""; URL.revokeObjectURL(url); }
}

export function sampleSilhouette(name) {
    const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = name === "fish" ? 160 : 256;
    const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff";
    const paths = {
        rocket: "M128 14 Q186 65 170 161 L205 207 161 195 149 231 107 231 95 195 51 207 86 161 Q70 65 128 14Z",
        fish: "M20 80 Q102 -12 193 60 L245 21 235 80 245 139 193 100 Q102 172 20 80Z",
        tree: "M128 12 195 98 172 98 221 166 191 166 236 218 141 218 141 246 115 246 115 218 20 218 65 166 35 166 84 98 61 98Z"
    };
    if (name === "luminance") {
        const gradient = ctx.createRadialGradient(115, 110, 8, 128, 128, 115);
        gradient.addColorStop(0, "#fff"); gradient.addColorStop(0.45, "#777"); gradient.addColorStop(1, "#000");
        ctx.fillStyle = gradient; ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = "#ddd"; ctx.fillRect(82, 95, 14, 65); ctx.fillStyle = "#333"; ctx.fillRect(155, 65, 18, 90);
    } else {
        if (!paths[name]) throw new RangeError("Unknown sample silhouette.");
        ctx.fill(new Path2D(paths[name]));
        if (name === "rocket") { ctx.globalCompositeOperation = "destination-out"; ctx.beginPath(); ctx.arc(128, 90, 19, 0, Math.PI * 2); ctx.fill(); }
    }
    const shape = sampleLocalImage(canvas, { mode: name === "luminance" ? "luminance" : "silhouette" });
    canvas.width = canvas.height = 0; return shape;
}
