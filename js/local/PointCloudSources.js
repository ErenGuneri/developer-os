import { defaultPointCapacity, normalizeCloud, pointLimit, validCoordinate } from "./PointCloudProjection.js";

export const pointCloudLimits = Object.freeze({ bytes: 4 * 1024 * 1024, vertices: 60000, faces: 50000, triangles: 100000, corners: 48 });
const tau = Math.PI * 2;
const cross = (a, b, c) => {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
    return [y * dz - z * dy, z * dx - x * dz, x * dy - y * dx];
};

function randomSource(seed) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError("Seed must be an unsigned 32-bit integer.");
    return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

export function sampleSurface(triangles, count = defaultPointCapacity, seed = 14) {
    return normalizeCloud(sampleSurfacePoints(triangles, count, seed));
}

export function sampleSurfacePoints(triangles, count, seed, { weight, even = false } = {}) {
    if (!Number.isInteger(count) || count < 1 || count > pointLimit || triangles.length > pointCloudLimits.triangles) throw new RangeError("Invalid mesh point budget.");
    const random = randomSource(seed);
    const weighted = [];
    let area = 0;
    for (const triangle of triangles) {
        const normal = cross(...triangle.positions);
        const length = Math.hypot(...normal);
        if (length > 0) {
            const unit = normal.map(v => v / length);
            const surfaceWeight = weight ? weight(triangle, unit) : 1;
            if (!Number.isFinite(surfaceWeight) || surfaceWeight < 0) throw new RangeError("Invalid surface weight.");
            if (surfaceWeight === 0) continue;
            area += length / 2 * surfaceWeight;
            weighted.push({ triangle, end: area, normal: unit, samples: 0 });
        }
    }
    if (!weighted.length || !Number.isFinite(area)) throw new TypeError("The mesh has no valid triangle surfaces.");
    const points = [];
    // One sample per area stratum improves evenness while keeping reproducible barycentric samples.
    for (let i = 0; i < count; i++) {
        const target = (i + random()) / count * area;
        let low = 0, high = weighted.length - 1;
        while (low < high) { const middle = (low + high) >>> 1; if (target < weighted[middle].end) high = middle; else low = middle + 1; }
        const surface = weighted[low];
        const { triangle, normal } = surface;
        const [a, b, c] = triangle.positions;
        // A seeded low-discrepancy sequence prevents clusters on large flat faces.
        const index = surface.samples++;
        if (even && index === 0) surface.phase = [random(), random()];
        const u = Math.sqrt(even ? (surface.phase[0] + index * 0.754877666) % 1 : random());
        const v = even ? (surface.phase[1] + index * 0.569840291) % 1 : random();
        const wa = 1 - u, wb = u * (1 - v), wc = u * v;
        const normals = triangle.normals;
        const interpolated = normals?.every(Boolean) ? normal.map((_, axis) =>
            normals[0][axis] * wa + normals[1][axis] * wb + normals[2][axis] * wc) : normal;
        points.push({ x: a[0] * wa + b[0] * wb + c[0] * wc, y: a[1] * wa + b[1] * wb + c[1] * wc,
            z: a[2] * wa + b[2] * wb + c[2] * wc, normal: Math.hypot(...interpolated) ? interpolated : normal,
            accent: random() < 0.17 });
    }
    return points;
}

function triangulate(face, vertices, output, normals) {
    const emit = (a, b, c) => {
        if (output.length >= pointCloudLimits.triangles) throw new RangeError("Too many OBJ triangles.");
        const corners = [face[a], face[b], face[c]];
        output.push({ positions: corners.map(p => vertices[p.vertex]), normals: corners.map(p => normals[p.normal] ?? null) });
    };
    if (face.length === 3) { emit(0, 1, 2); return; }
    const positions = face.map(p => vertices[p.vertex]);
    const normal = [0, 0, 0];
    for (let i = 1; i < positions.length - 1; i++) {
        const n = cross(positions[0], positions[i], positions[i + 1]);
        for (let axis = 0; axis < 3; axis++) normal[axis] += n[axis];
    }
    const drop = Math.abs(normal[0]) >= Math.max(Math.abs(normal[1]), Math.abs(normal[2])) ? 0 : Math.abs(normal[1]) >= Math.abs(normal[2]) ? 1 : 2;
    const axes = [(drop + 1) % 3, (drop + 2) % 3], winding = Math.sign(normal[drop]);
    if (!winding) throw new TypeError("Degenerate OBJ polygon.");
    const turn = (a, b, c) => winding * ((positions[b][axes[0]] - positions[a][axes[0]]) * (positions[c][axes[1]] - positions[a][axes[1]]) -
        (positions[b][axes[1]] - positions[a][axes[1]]) * (positions[c][axes[0]] - positions[a][axes[0]]));
    const between = (a, b, p) => axes.every(axis => positions[p][axis] >= Math.min(positions[a][axis], positions[b][axis]) &&
        positions[p][axis] <= Math.max(positions[a][axis], positions[b][axis]));
    for (let a = 0; a < face.length; a++) {
        const b = (a + 1) % face.length;
        for (let c = a + 2; c < face.length; c++) {
            const d = (c + 1) % face.length;
            if (a === d) continue;
            const abC = turn(a, b, c), abD = turn(a, b, d), cdA = turn(c, d, a), cdB = turn(c, d, b);
            if (Math.sign(abC) * Math.sign(abD) < 0 && Math.sign(cdA) * Math.sign(cdB) < 0 ||
                !abC && between(a, b, c) || !abD && between(a, b, d) ||
                !cdA && between(c, d, a) || !cdB && between(c, d, b)) throw new TypeError("OBJ faces must be simple polygons.");
        }
    }
    const ring = positions.map((_, i) => i);
    while (ring.length > 3) {
        let found = false;
        for (let i = 0; i < ring.length; i++) {
            const a = ring[(i + ring.length - 1) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length];
            const direction = turn(a, b, c);
            if (direction < 0 || direction > 0 && ring.some(p => p !== a && p !== b && p !== c &&
                turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0)) continue;
            if (direction > 0) emit(a, b, c);
            ring.splice(i, 1); found = true; break;
        }
        if (!found) throw new TypeError("Could not triangulate OBJ polygon.");
    }
    emit(...ring);
}

const numberPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const indexPattern = /^[+-]?\d+$/;
function objIndex(text, length) {
    const index = Number(text);
    if (!indexPattern.test(text) || !Number.isSafeInteger(index) || !index) throw new TypeError("Invalid OBJ index.");
    const resolved = index < 0 ? length + index : index - 1;
    if (resolved < 0) throw new TypeError("OBJ index out of range.");
    return resolved;
}

export function parseOBJ(text) {
    if (typeof text !== "string" || text.length > pointCloudLimits.bytes) throw new RangeError("OBJ exceeds 4 MiB.");
    const vertices = [], normals = [], faces = [], triangles = [];
    for (const line of text.split(/\r?\n/)) {
        const [type, ...fields] = line.split("#", 1)[0].trim().split(/\s+/);
        if (type === "v" || type === "vn") {
            const records = type === "v" ? vertices : normals;
            const xyz = fields.slice(0, 3).map(Number);
            if (records.length >= pointCloudLimits.vertices || xyz.length !== 3 ||
                !fields.slice(0, 3).every(v => numberPattern.test(v)) || !xyz.every(validCoordinate)) throw new TypeError("Invalid or excessive OBJ coordinates.");
            if (type === "vn") {
                const length = Math.hypot(...xyz);
                if (!length) throw new TypeError("Invalid OBJ normal.");
                records.push(xyz.map(v => v / length));
            } else records.push(xyz);
        } else if (type === "f") {
            if (fields.length < 3 || fields.length > pointCloudLimits.corners || faces.length >= pointCloudLimits.faces) throw new RangeError("Invalid or excessive OBJ faces.");
            faces.push(fields.map(field => {
                if (!/^[+-]?\d+(?:\/[+-]?\d+|\/(?:[+-]?\d+)?\/[+-]?\d+)?$/.test(field)) throw new TypeError("Invalid OBJ face.");
                const [v, texture, n] = field.split("/");
                if (texture && (!Number.isSafeInteger(Number(texture)) || !Number(texture))) throw new TypeError("Invalid OBJ face.");
                return { vertex: objIndex(v, vertices.length), normal: n ? objIndex(n, normals.length) : null };
            }));
        }
    }
    if (!faces.length) throw new TypeError("OBJ must contain polygon faces.");
    for (const face of faces) {
        if (face.some(p => p.vertex >= vertices.length || p.normal !== null && p.normal >= normals.length)) throw new TypeError("OBJ index out of range.");
        if (new Set(face.map(p => p.vertex)).size !== face.length) throw new TypeError("OBJ face repeats a vertex.");
        triangulate(face, vertices, triangles, normals);
    }
    return triangles;
}

export function parsePointJSON(text) {
    if (typeof text !== "string" || text.length > pointCloudLimits.bytes) throw new RangeError("JSON exceeds 4 MiB.");
    const data = JSON.parse(text);
    return normalizeCloud(data?.points);
}

function surface(triangles, position, rows, columns, normal) {
    const points = [], normals = [];
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= columns; j++) {
        points.push(position(j / columns, i / rows));
        if (normal) normals.push(normal(j / columns, i / rows));
    }
    const emit = (a, b, c) => triangles.push({ positions: [points[a], points[b], points[c]],
        normals: normal ? [normals[a], normals[b], normals[c]] : null });
    for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
        const a = i * (columns + 1) + j, b = a + columns + 1;
        emit(a, b, b + 1); emit(a, b + 1, a + 1);
    }
}

export function proceduralCloud(name, count = pointLimit, seed = 14) {
    const triangles = [];
    const around = (u, radius, y) => [radius * Math.cos(u * tau), y, radius * Math.sin(u * tau)];
    if (name === "sphere") {
        const sphere = (u, v) => around(u, Math.cos((v - 0.5) * Math.PI), Math.sin((v - 0.5) * Math.PI));
        surface(triangles, sphere, 26, 48, sphere);
    } else if (name === "cube") {
        for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
            const face = (u, v) => {
                const xyz = [0, 0, 0]; xyz[axis] = side;
                xyz[(axis + 1) % 3] = u * 2 - 1; xyz[(axis + 2) % 3] = v * 2 - 1; return xyz;
            };
            const normal = [0, 0, 0]; normal[axis] = side;
            surface(triangles, face, 1, 1, () => normal);
        }
    } else if (name === "torus") {
        surface(triangles, (u, v) => around(u, 0.73 + 0.31 * Math.cos(v * tau), 0.31 * Math.sin(v * tau)), 24, 48,
            (u, v) => around(u, Math.cos(v * tau), Math.sin(v * tau)));
    } else if (name === "cylinder") {
        surface(triangles, (u, v) => around(u, 0.68, v * 1.8 - 0.9), 1, 48, u => around(u, 1, 0));
        for (const side of [-1, 1]) surface(triangles, (u, v) => around(u, v * 0.68, side * 0.9), 1, 48, () => [0, side, 0]);
    } else if (name === "helix") {
        surface(triangles, (u, v) => {
            const radius = Math.sin(v * Math.PI) ** 0.65 * (0.7 + 0.24 * Math.cos(3 * u * tau - 1.8 * v * tau));
            return around(u, radius, v * 2.35 - 1.175);
        }, 48, 72);
    } else throw new TypeError("Unknown procedural object.");
    return sampleSurface(triangles, count, seed);
}

export function readPointFile(file, signal) {
    if (!(file instanceof Blob) || file.size > pointCloudLimits.bytes || !/\.(obj|json)$/i.test(file.name)) return Promise.reject(new TypeError("Use a local OBJ or JSON file up to 4 MiB."));
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        const cancel = () => reader.abort();
        if (signal?.aborted) { reject(new DOMException("Cancelled", "AbortError")); return; }
        signal?.addEventListener("abort", cancel, { once: true });
        reader.onloadend = () => {
            signal?.removeEventListener("abort", cancel);
            if (typeof reader.result === "string") resolve(reader.result);
            else reject(reader.error ?? new DOMException("Cancelled", "AbortError"));
        };
        reader.readAsText(file);
    });
}
