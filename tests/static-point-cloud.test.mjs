import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { convertStaticCloud, staticGLBTriangles } from "../scripts/convert-static-cloud.mjs";
import { decodeStaticCloud, encodeStaticCloud, loadStaticCloud } from "../js/local/StaticPointCloud.js";
import { parseOBJ, sampleSurface } from "../js/local/PointCloudSources.js";
import { PointCloudMorph, orbit3DDefaults } from "../js/local/PointCloudMorph.js";
import { pointCloudSettings } from "../js/local/PointCloudCanvas.js";
import { AnimatedModelCycle } from "../js/local/AnimatedModelCycle.js";

const fixture = new URL("./fixtures/beacon.obj", import.meta.url);
const source = async count => sampleSurface(parseOBJ(await fs.readFile(fixture, "utf8")), count, 14);

function glbFixture() {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const json = JSON.stringify({
        asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0, translation: [2, 3, 4] }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 } }] }],
        buffers: [{ byteLength: 72 }],
        bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 36 }],
        accessors: [
            { bufferView: 0, count: 3, type: "VEC3", componentType: 5126, min: [0, 0, 0], max: [1, 1, 0] },
            { bufferView: 1, count: 3, type: "VEC3", componentType: 5126 }
        ]
    });
    const jsonLength = Math.ceil(json.length / 4) * 4;
    const buffer = Buffer.alloc(28 + jsonLength + 72);
    [0x46546c67, 2, buffer.length, jsonLength, 0x4e4f534a].forEach((value, index) => buffer.writeUInt32LE(value, index * 4));
    buffer.write(json.padEnd(jsonLength), 20);
    buffer.writeUInt32LE(72, 20 + jsonLength);
    buffer.writeUInt32LE(0x004e4942, 24 + jsonLength);
    Buffer.from(positions.buffer).copy(buffer, 28 + jsonLength);
    Buffer.from(normals.buffer).copy(buffer, 64 + jsonLength);
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

test("OBJ and static GLB use deterministic point conversion with normals and compact storage", async () => {
    const owned = await fs.mkdtemp(path.join(os.tmpdir(), "developer-os-static-test-"));
    try {
        const model = await source(4000);
        const first = encodeStaticCloud(model);
        const output = path.join(owned, "beacon.dopc");
        assert.equal(await convertStaticCloud(fileURLToPath(fixture), output), 52008);
        assert.deepEqual(await fs.readFile(output), Buffer.from(first));
        const decoded = decodeStaticCloud(first);
        assert.equal(decoded.model.length, model.length);
        assert.ok(decoded.model.every((point, i) => Math.abs(Math.hypot(...point.normal) - 1) < 1e-9 &&
            Math.hypot(point.x - model[i].x, point.y - model[i].y, point.z - model[i].z) < 0.00003));
        const glb = glbFixture();
        const triangles = await staticGLBTriangles(glb);
        assert.deepEqual(triangles[0].positions, [[2, 3, 4], [3, 3, 4], [2, 4, 4]]);
        assert.deepEqual(triangles[0].normals, [[0, 0, 1], [0, 0, 1], [0, 0, 1]]);
        const glbPath = path.join(owned, "triangle.glb");
        await fs.writeFile(glbPath, Buffer.from(glb));
        assert.equal(await convertStaticCloud(glbPath, path.join(owned, "triangle.dopc"), 16), 216);
        await assert.rejects(staticGLBTriangles(glb.slice(0, -1)), /header/i);
        assert.throws(() => decodeStaticCloud(first.slice(0, -1)), /header/i);
        new DataView(first).setInt16(14, 0, true);
        new DataView(first).setInt16(16, 0, true);
        new DataView(first).setInt16(18, 0, true);
        assert.throws(() => decodeStaticCloud(first), /invalid DOPC point/i);
    } finally {
        if (path.dirname(owned) === path.resolve(os.tmpdir()) && path.basename(owned).startsWith("developer-os-static-test-")) {
            await fs.rm(owned, { recursive: true, force: true });
        }
    }
});

test("runtime point asset loading handles malformed, missing, oversized and cancelled responses", async t => {
    const prior = { document: globalThis.document, location: globalThis.location };
    const baseURI = "https://example.com/developer-os/";
    Object.assign(globalThis, { document: { baseURI }, location: new URL(baseURI) });
    t.after(() => {
        for (const key of Object.keys(prior)) {
            if (prior[key] === undefined) delete globalThis[key];
            else globalThis[key] = prior[key];
        }
    });
    const model = encodeStaticCloud(await source(12));
    t.mock.method(globalThis, "fetch", async (url, { signal }) => {
        signal?.throwIfAborted();
        if (url.pathname.endsWith("/ok.dopc")) return new Response(model);
        if (url.pathname.endsWith("/invalid.dopc")) return new Response(model.slice(0, 8));
        if (url.pathname.endsWith("/large.dopc")) return new Response(new Uint8Array(150000));
        return new Response(null, { status: 404 });
    });
    assert.equal((await loadStaticCloud("./ok.dopc")).model.length, 12);
    await assert.rejects(loadStaticCloud("./missing.dopc"), /404/);
    await assert.rejects(loadStaticCloud("./invalid.dopc"), /header/i);
    await assert.rejects(loadStaticCloud("./large.dopc"), /budget/i);
    await assert.rejects(loadStaticCloud("https://example.net/ok.dopc"), /local/i);
    await assert.rejects(loadStaticCloud("./ok.dopc", AbortSignal.abort()), { name: "AbortError" });
});

test("static sources use the same bounded Orbit pool and data-driven cycle order", async () => {
    const a = decodeStaticCloud(encodeStaticCloud(await source(64)));
    const b = decodeStaticCloud(encodeStaticCloud(await source(80)));
    const settings = { ...pointCloudSettings, count: 50 };
    const pool = new PointCloudMorph(a, settings);
    const base = pool.model;
    pool.begin(b, { ...settings, count: 60 }, orbit3DDefaults);
    assert.equal(pool.transition.duration, 2.3);
    pool.update(0.8, { ...settings, count: 60 });
    assert.ok(base.some(point => point.transient));
    pool.update(0, { ...settings, count: 60 }, true);
    assert.equal(pool.model, base);
    assert.equal(base.activeCount, 60);
    pool.dispose();
    assert.equal(b.model.length, 0);

    const visited = [];
    const cycle = new AnimatedModelCycle(key => { visited.push(key); return true; }, undefined, ["second", "first", "third"]);
    cycle.select("second");
    cycle.configure({ enabled: true, second: 1, first: 2, third: 3 });
    for (const dwell of [1, 2, 3]) {
        cycle.update(dwell);
        await new Promise(resolve => setImmediate(resolve));
    }
    assert.deepEqual(visited, ["first", "third", "second"]);
    cycle.update(20, { reduced: true });
    assert.equal(cycle.enabled, false);
    const solo = new AnimatedModelCycle(() => assert.fail(), undefined, ["solo"]);
    solo.select("solo");
    solo.configure({ enabled: true });
    assert.equal(solo.enabled, false);
});
