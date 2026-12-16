import { pointLimit } from "./PointCloudProjection.js";

// DOPC v1: 8 byte header then signed normalized XYZ and normals, plus an accent byte.
const magic = 0x43504f44;
const stride = 13;
const maximumBytes = 8 + pointLimit * stride;

export function encodeStaticCloud(points) {
    if (!points.length || points.length > pointLimit) throw new RangeError("Invalid point count.");
    const data = new ArrayBuffer(8 + points.length * stride);
    const view = new DataView(data);
    view.setUint32(0, magic, true);
    view.setUint16(4, 1, true);
    view.setUint16(6, points.length, true);
    for (const [index, point] of points.entries()) {
        const values = [point.x, point.y, point.z, ...point.normal];
        if (values.length !== 6 || !values.every(n => Number.isFinite(n) && Math.abs(n) <= 1) ||
            !Math.hypot(...point.normal)) throw new TypeError("Expected normalized positions and normals.");
        const offset = 8 + index * stride;
        values.forEach((value, axis) => view.setInt16(offset + axis * 2, Math.round(value * 32767), true));
        view.setUint8(offset + 12, Number(Boolean(point.accent)));
    }
    return data;
}

export function mobileStaticSampleOrder(available, { baseCount, canvasCount, count, weightedFrom = available }) {
    const boundary = Math.min(baseCount, available);
    const fallback = Math.min(canvasCount, boundary);
    const indices = Array.from({ length: fallback }, (_, i) => Math.floor(i * boundary / fallback));
    const used = new Set(indices);
    const start = Math.min(available, Math.max(boundary, weightedFrom));
    const general = Array.from({ length: start }, (_, i) => i).filter(i => !used.has(i));
    const weightedLength = available - start;
    const extra = Math.max(0, Math.min(available, count) - fallback);
    // Use the baked feature-weighted range for three quarters of the additions
    // while retaining even sampling over the original whole-model range.
    const weighted = Math.min(weightedLength, Math.max(extra - general.length, Math.round(extra * 0.75)));
    const uniform = extra - weighted;
    for (let i = 0; i < uniform; i++) indices.push(general[Math.floor((i + 0.5) * general.length / uniform)]);
    for (let i = 0; i < weighted; i++) indices.push(start + Math.floor((i + 0.5) * weightedLength / weighted));
    return { indices, stablePrefixes: [fallback] };
}

export function decodeStaticCloud(data, { limit = pointLimit, stablePrefixes, mobile } = {}) {
    if (data.byteLength < 8 || data.byteLength > maximumBytes) throw new RangeError("Invalid point-cloud size.");
    const view = new DataView(data);
    const count = view.getUint16(6, true);
    if (view.getUint32(0, true) !== magic || view.getUint16(4, true) !== 1 || !count ||
        data.byteLength !== 8 + count * stride) throw new TypeError("Invalid DOPC header.");
    const selection = mobile && mobileStaticSampleOrder(count, mobile);
    const model = [];
    const length = selection?.indices.length ?? Math.min(count, limit);
    for (let i = 0; i < length; i++) {
        const offset = 8 + (selection?.indices[i] ?? i) * stride;
        const [x, y, z, nx, ny, nz] = Array.from({ length: 6 }, (_, axis) =>
            view.getInt16(offset + axis * 2, true) / 32767);
        const normalLength = Math.hypot(nx, ny, nz), accent = view.getUint8(offset + 12);
        if (Math.hypot(x, y, z) > 1.001 || Math.abs(normalLength - 1) > 0.001 || accent > 1) {
            throw new TypeError("Invalid DOPC point.");
        }
        model.push({ x, y, z, normal: [nx / normalLength, ny / normalLength, nz / normalLength], accent: Boolean(accent), opacity: 1 });
    }
    stablePrefixes = selection?.stablePrefixes ?? stablePrefixes;
    Object.assign(model, { revision: 0, appearanceRevision: 0 });
    // The shared morph presenter uses the same source interface for both kinds of assets.
    return {
        model, samples: model, time: 0, moving: false,
        sampleOrder: stablePrefixes && Int32Array.from(model.keys()),
        stablePrefixes,
        seek() {}, update() {}, updateGeometry() {}, dispose() { model.length = 0; }
    };
}

export async function loadStaticCloud(asset, signal, density) {
    const url = new URL(asset, document.baseURI);
    if (url.origin !== location.origin || !/\.dopc$/i.test(url.pathname)) {
        throw new TypeError("Use a local .dopc project asset.");
    }
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`Point cloud unavailable (${response.status}).`);
    if (Number(response.headers.get("Content-Length")) > maximumBytes) throw new RangeError("Point cloud exceeds its byte budget.");
    const reader = response.body.getReader();
    const storage = new Uint8Array(maximumBytes);
    let used = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (used + value.length > maximumBytes) throw new RangeError("Point cloud exceeds its byte budget.");
            storage.set(value, used);
            used += value.length;
        }
    } finally {
        await reader.cancel();
    }
    return decodeStaticCloud(storage.buffer.slice(0, used), density);
}
