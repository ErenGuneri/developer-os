import { LoadingManager } from "../../vendor/three/r187/three.module.js";
import { GLTFLoader } from "../../vendor/three/r187/addons/loaders/GLTFLoader.js";
import { clone } from "../../vendor/three/r187/addons/utils/SkeletonUtils.js";
import { validateGLB, animatedAssetLimits } from "./GLBValidation.js";
import { creaturePresets } from "./animatedModelPresets.js";
export { creaturePresets };
const cache = new Map();
export const animatedAssetStats = { parses: 0 };

function disposeTemplate(asset) {
    const geometries = new Set(), materials = new Set(), skeletons = new Set();
    for (const scene of asset.gltf.scenes) scene.traverse(o => {
        if (o.geometry) geometries.add(o.geometry);
        if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
        if (o.skeleton) skeletons.add(o.skeleton);
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); skeletons.forEach(s => s.dispose());
}
function release(asset) { if (!asset.cached && !asset.refs) disposeTemplate(asset); }
export function clearAnimatedAssetCache() {
    for (const promise of cache.values()) promise.then(a => { a.cached = false; release(a); }).catch(() => {});
    cache.clear();
}
window.addEventListener("pagehide", event => { if (!event.persisted) clearAnimatedAssetCache(); });
async function bytesFor(source) {
    if (source instanceof File) {
        if (!/\.glb$/i.test(source.name) || source.size > animatedAssetLimits.bytes) throw new RangeError("Select a GLB up to 16 MiB.");
        return source.arrayBuffer();
    }
    if (!Object.values(creaturePresets).some(p => p.url === source)) throw new TypeError("Only bundled creature URLs or local GLB files are allowed.");
    const response = await fetch(source, { credentials: "omit" });
    if (!response.ok) throw new Error(`Model unavailable (${response.status}). Check assets/models/space-odyssey/.`);
    if (Number(response.headers.get("content-length")) > animatedAssetLimits.bytes) throw new RangeError("GLB exceeds 16 MiB.");
    const reader = response.body.getReader();
    const chunks = []; let total = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read(); if (done) break;
            total += value.length;
            if (total > animatedAssetLimits.bytes) throw new RangeError("GLB exceeds 16 MiB.");
            chunks.push(value);
        }
    } finally { await reader.cancel(); }
    const bytes = new Uint8Array(total); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return bytes.buffer;
}
async function parseAsset(source) {
    const bytes = await bytesFor(source);
    validateGLB(bytes);
    const manager = new LoadingManager();
    manager.setURLModifier(() => { throw new TypeError("External GLB resources are disabled."); });
    const gltf = await new GLTFLoader(manager).parseAsync(bytes, "");
    animatedAssetStats.parses++;
    return { gltf, refs: 0, cached: true };
}
export async function acquireAnimatedAsset(source) {
    let pending = cache.get(source);
    if (!pending) {
        pending = parseAsset(source); cache.set(source, pending);
        pending.catch(() => { if (cache.get(source) === pending) cache.delete(source); });
        if (cache.size > 2) {
            const [key, oldest] = cache.entries().next().value; cache.delete(key);
            oldest.then(a => { a.cached = false; release(a); }).catch(() => {});
        }
    } else { cache.delete(source); cache.set(source, pending); }
    const asset = await pending;
    asset.refs++;
    let released = false;
    return { scene: clone(asset.gltf.scene), clips: asset.gltf.animations, metadata: asset, release() {
        if (released) return; released = true; asset.refs--; release(asset);
    } };
}
