export const animatedAssetLimits = Object.freeze({ bytes: 16 * 1024 * 1024, vertices: 60000, triangles: 100000,
    nodes: 512, joints: 256, clips: 32, keyframes: 1000000 });

// Reject resource references before GLTFLoader sees them: this lab supports
// self-contained, uncompressed triangle GLBs, without images or morph targets.
export function validateGLB(data) {
    if (!(data instanceof ArrayBuffer) || data.byteLength < 28 || data.byteLength > animatedAssetLimits.bytes) throw new RangeError("Use a self-contained GLB up to 16 MiB.");
    const view = new DataView(data);
    if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== data.byteLength) throw new TypeError("Invalid GLB 2.0 header.");
    let json, binary = false, binaryLength = 0;
    for (let offset = 12; offset < data.byteLength;) {
        if (offset + 8 > data.byteLength) throw new TypeError("Truncated GLB chunk.");
        const length = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
        offset += 8;
        if (length % 4 || offset + length > data.byteLength) throw new TypeError("Invalid GLB chunk bounds.");
        if (type === 0x4e4f534a && !json && offset === 20 && length <= 4 * 1024 * 1024) json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, offset, length)));
        else if (type === 0x004e4942 && json && !binary) { binary = true; binaryLength = length; }
        else throw new TypeError("Unsupported GLB chunk.");
        offset += length;
    }
    if (json?.asset?.version !== "2.0" || !binary || json.buffers?.length !== 1 || json.buffers[0].uri !== undefined ||
        json.images?.length || json.textures?.length || json.extensionsUsed?.some(x => x !== "KHR_materials_unlit") ||
        json.extensionsRequired?.some(x => x !== "KHR_materials_unlit")) throw new TypeError("Use an uncompressed GLB with no textures or external resources.");
    const limits = animatedAssetLimits;
    if (!Number.isInteger(json.buffers[0].byteLength) || json.buffers[0].byteLength > binaryLength || json.buffers[0].byteLength < 0) throw new TypeError("Invalid embedded buffer length.");
    for (const v of json.bufferViews ?? []) if (v.buffer !== 0 || !Number.isInteger(v.byteLength) || v.byteLength < 0 ||
        !Number.isInteger(v.byteOffset ?? 0) || (v.byteOffset ?? 0) < 0 || (v.byteOffset ?? 0) + v.byteLength > json.buffers[0].byteLength) throw new TypeError("Invalid embedded buffer view.");
    let accessorItems = 0;
    for (const a of json.accessors ?? []) {
        if (!Number.isInteger(a.count) || a.count < 0 || a.count > limits.keyframes) throw new RangeError("Invalid GLB accessor count.");
        accessorItems += a.count;
    }
    if (accessorItems > 4000000) throw new RangeError("GLB accessor budget exceeded.");
    if (!json.nodes?.length || json.nodes.length > limits.nodes || (json.animations?.length ?? 0) > limits.clips ||
        json.skins?.some(s => !s.joints?.length || s.joints.length > limits.joints)) throw new RangeError("GLB scene or skeleton exceeds lab limits.");
    let vertices = 0, triangles = 0, keyframes = 0;
    for (const mesh of json.meshes ?? []) for (const p of mesh.primitives ?? []) {
        const pos = json.accessors?.[p.attributes?.POSITION];
        const index = p.indices === undefined ? pos : json.accessors?.[p.indices];
        if (!pos || !index || pos.type !== "VEC3" || !Number.isInteger(pos.count) || pos.count < 3 ||
            (p.mode ?? 4) !== 4 || p.targets?.length || p.attributes.JOINTS_1 !== undefined || p.extensions) throw new TypeError("Only triangle meshes with up to four skin weights and no morph targets are supported.");
        vertices += pos.count; triangles += index.count / 3;
    }
    for (const animation of json.animations ?? []) for (const sampler of animation.samplers ?? []) keyframes += json.accessors?.[sampler.input]?.count ?? Infinity;
    if (!vertices || vertices > limits.vertices || !Number.isInteger(triangles) || triangles > limits.triangles || keyframes > limits.keyframes) throw new RangeError("GLB geometry or animation exceeds lab limits.");
    for (const node of json.nodes) for (const key of ["translation", "rotation", "scale", "matrix"]) {
        if (node[key]?.some(v => !Number.isFinite(v) || Math.abs(v) > 1e6)) throw new TypeError("Invalid GLB transform.");
    }
    const visited = new Set(), stack = new Set();
    function visit(index, depth = 0) {
        if (!Number.isInteger(index) || !json.nodes[index] || stack.has(index) || depth > 128) throw new TypeError("Invalid or cyclic GLB hierarchy.");
        if (visited.has(index)) return;
        stack.add(index);
        for (const child of json.nodes[index].children ?? []) visit(child, depth + 1);
        stack.delete(index); visited.add(index);
    }
    json.nodes.forEach((_, i) => visit(i));
    return json;
}
