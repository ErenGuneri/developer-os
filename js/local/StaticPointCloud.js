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

export function decodeStaticCloud(data, { limit = pointLimit, stablePrefixes } = {}) {
    if (data.byteLength < 8 || data.byteLength > maximumBytes) throw new RangeError("Invalid point-cloud size.");
    const view = new DataView(data);
    const count = view.getUint16(6, true);
    if (view.getUint32(0, true) !== magic || view.getUint16(4, true) !== 1 || !count ||
        data.byteLength !== 8 + count * stride) throw new TypeError("Invalid DOPC header.");
    const model = [];
    const end = 8 + Math.min(count, limit) * stride;
    for (let offset = 8; offset < end; offset += stride) {
        const [x, y, z, nx, ny, nz] = Array.from({ length: 6 }, (_, axis) =>
            view.getInt16(offset + axis * 2, true) / 32767);
        const length = Math.hypot(nx, ny, nz), accent = view.getUint8(offset + 12);
        if (Math.hypot(x, y, z) > 1.001 || Math.abs(length - 1) > 0.001 || accent > 1) {
            throw new TypeError("Invalid DOPC point.");
        }
        model.push({ x, y, z, normal: [nx / length, ny / length, nz / length], accent: Boolean(accent), opacity: 1 });
    }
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
