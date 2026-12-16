export const pointLimit = 12000;
export const defaultPointCapacity = 8000;
const normalized = new WeakSet();
const coordinateLimit = 1e9;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const validCoordinate = value => Number.isFinite(value) && Math.abs(value) <= coordinateLimit;

export function normalizeCloud(raw) {
    if (!Array.isArray(raw) || !raw.length || raw.length > pointLimit) throw new RangeError(`Use 1–${pointLimit} points.`);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const point of raw) {
        const xyz = [point?.x, point?.y, point?.z];
        if (!xyz.every(validCoordinate)) throw new TypeError("Invalid XYZ coordinates.");
        for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], xyz[i]); max[i] = Math.max(max[i], xyz[i]); }
    }
    const [cx, cy, cz] = min.map((value, i) => (value + max[i]) / 2);
    let radius = 0;
    for (const p of raw) radius = Math.max(radius, Math.hypot(p.x - cx, p.y - cy, p.z - cz));
    const scale = radius || 1;
    const model = Object.freeze(raw.map((p, id) => {
        let normal = p.normal ?? null;
        if (normal !== null) {
            if (!Array.isArray(normal) || normal.length !== 3 || !normal.every(validCoordinate)) throw new TypeError("Invalid point normal.");
            const length = Math.hypot(...normal);
            if (!length) throw new TypeError("Point normals must be nonzero.");
            normal = Object.freeze(normal.map(value => value / length));
        }
        const opacity = p.opacity ?? 1;
        if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1 ||
            p.color !== undefined && (typeof p.color !== "string" || !/^#[\da-f]{6}$/i.test(p.color)) ||
            p.accent !== undefined && typeof p.accent !== "boolean") throw new TypeError("Invalid point appearance.");
        return Object.freeze({ id, x: (p.x - cx) / scale, y: (p.y - cy) / scale, z: (p.z - cz) / scale,
            normal, opacity, color: p.color, accent: p.accent ?? false });
    }));
    normalized.add(model);
    return model;
}
export const asNormalizedCloud = model => normalized.has(model) ? model : normalizeCloud(model);

// Column vectors. Apply right-handed X, then Y, then Z rotations in radians.
export function rotationMatrix(x, y, z, out = new Float64Array(9)) {
    const sx = Math.sin(x), cx = Math.cos(x), sy = Math.sin(y), cy = Math.cos(y), sz = Math.sin(z), cz = Math.cos(z);
    out[0] = cz * cy; out[1] = cz * sy * sx - sz * cx; out[2] = cz * sy * cx + sz * sx;
    out[3] = sz * cy; out[4] = sz * sy * sx + cz * cx; out[5] = sz * sy * cx - cz * sx;
    out[6] = -sy; out[7] = cy * sx; out[8] = cy * cx;
    return out;
}

export const pointCameraDefaults = Object.freeze({ projection: "perspective", distance: 3.5, fov: 42, zoom: 1, near: 0.12 });
export const createProjectionBuffer = () => ({ rotation: new Float64Array(9), records: [], visible: [] });

// XYZ model data stays immutable. Records are ephemeral CSS-pixel results reused between frames.
export function projectCloud(model, rotation, camera, width, height, count, buffer, { frontOnly = false, lighting = false } = {}, presentationLimit = Infinity) {
    const { records, visible } = buffer;
    visible.length = 0;
    if (!(width > 0 && height > 0 && Number.isFinite(width + height))) return visible;
    const m = rotationMatrix(rotation.x, rotation.y, rotation.z, buffer.rotation);
    const focal = Math.min(width, height) * 0.44 / Math.tan(camera.fov * Math.PI / 360) * camera.zoom;
    const perspective = camera.projection === "perspective";
    const n = Math.min(model.length, model.presentation ? Math.min(model.activeCount, presentationLimit) : count);
    for (let i = 0; i < n; i++) {
        const point = model[model.presentation ? i : Math.floor(i * model.length / n)];
        const { x, y, z, normal } = point;
        const rx = m[0] * x + m[1] * y + m[2] * z;
        const ry = m[3] * x + m[4] * y + m[5] * z;
        const depth = camera.distance - (m[6] * x + m[7] * y + m[8] * z);
        if (!Number.isFinite(depth) || depth <= camera.near || point.opacity === 0 || point.participation === 0) continue;
        const scale = focal / (perspective ? depth : camera.distance);
        const px = width / 2 + rx * scale, py = height / 2 - ry * scale;
        if (!Number.isFinite(px + py) || px < 0 || py < 0 || px > width || py > height) continue;
        let light = 1;
        if (normal && (frontOnly || lighting)) {
            const [nx, ny, nz] = normal;
            const vx = m[0] * nx + m[1] * ny + m[2] * nz;
            const vy = m[3] * nx + m[4] * ny + m[5] * nz;
            const vz = m[6] * nx + m[7] * ny + m[8] * nz;
            if (frontOnly && (perspective ? -rx * vx - ry * vy + depth * vz : vz) <= 0) continue;
            if (lighting) light = 0.46 + 0.54 * Math.max(0, -0.36 * vx + 0.48 * vy + 0.8 * vz);
        }
        const record = records[i] ??= {};
        record.point = point; record.id = point.id; record.x = px; record.y = py; record.depth = depth;
        record.depthCue = clamp((camera.distance - depth + 1) / 2, 0, 1);
        record.size = perspective ? clamp(camera.distance / depth, 0.35, 2.2) : 1;
        record.light = light;
        visible.push(record);
    }
    return visible;
}

const farToNear = (a, b) => b.depth - a.depth || a.id - b.id;
export function sortPointDepth(visible) { visible.sort(farToNear); }

export function projectedShape(visible, width, height) {
    if (!(width > 0 && height > 0)) throw new RangeError("A visible projection is required.");
    return { aspect: width / height, points: visible.map(p => ({
        x: p.x / width, y: p.y / height, opacity: p.point.opacity * (p.point.participation ?? 1), brightness: p.light
    })) };
}
