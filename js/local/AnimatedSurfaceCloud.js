import { AnimationMixer, Box3, LoopOnce, Matrix3, Vector3 } from "../../vendor/three/r187/three.module.js";
import { defaultPointCapacity, pointLimit } from "./PointCloudProjection.js";

const finite = v => Number.isFinite(v.x + v.y + v.z) && Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) < 1e9;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Retain the original evenly sampled base. Visit the remaining samples in
// bit-reversed order so any added prefix also covers the surface evenly.
function progressiveSampleOrder(count, baseCount) {
    const base = Array.from({length: baseCount}, (_, i) => Math.floor(i * count / baseCount));
    const used = new Set(base);
    const extra = Array.from({length: count}, (_, i) => i).filter(i => !used.has(i));
    const bits = Math.ceil(Math.log2(Math.max(1, extra.length)));
    for (let i = 0; i < 2 ** bits; i++) {
        let index = 0;
        for (let bit = 0; bit < bits; bit++) index = (index << 1) | ((i >>> bit) & 1);
        if (index < extra.length) base.push(extra[index]);
    }
    return Object.freeze(base);
}

// Animation owns a mutable pool explicitly separate from immutable static clouds.
// Every sample follows the exact three deformed vertices, never blended weights.
export class AnimatedSurfaceCloud {
    constructor(asset, { seed = 14, clip, count = defaultPointCapacity, stableBaseCount } = {}) {
        if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !Number.isInteger(count) || count < 1 || count > pointLimit) throw new RangeError("Invalid animated sample budget or seed.");
        if (stableBaseCount !== undefined && (!Number.isInteger(stableBaseCount) || stableBaseCount < 1 || stableBaseCount > count)) throw new RangeError("Invalid stable sample budget.");
        Object.assign(this, { asset, scene: asset.scene, clips: asset.clips, time: 0, playing: true, loop: true, speed: 1,
            frequency: 60, accumulator: 0, pendingDelta: 0, lockRoot: true, materialAccent: true, accentBrightness: 1, accentGlow: 1,
            revision: 0, deformationMs: 0 });
        this.meshes = []; this.roots = []; this.drifts = new Map();
        this.a = new Vector3(); this.b = new Vector3(); this.c = new Vector3(); this.normal = new Vector3();
        this.scene.traverse(o => {
            if (o.isMesh) {
                if (!o.geometry.attributes.position || o.isInstancedMesh) throw new TypeError("Unsupported GLB mesh.");
                o.frustumCulled = false;
                this.meshes.push({ mesh: o, positions: new Float64Array(o.geometry.attributes.position.count * 3),
                    stamps: new Uint32Array(o.geometry.attributes.position.count) });
            }
            if (o.isBone && !o.parent?.isBone || o.parent === this.scene && !o.isMesh) this.roots.push(o);
        });
        if (!this.meshes.length || !this.clips.length || !this.meshes.some(m => m.mesh.isSkinnedMesh)) throw new TypeError("GLB needs a skinned triangle mesh and animation clips.");
        if (this.clips.some(c => !Number.isFinite(c.duration) || c.duration <= 0 || c.duration > 300 || c.tracks.some(t => Array.from(t.values).some(v => !Number.isFinite(v))))) throw new TypeError("Invalid or overly long animation.");
        this.mixer = new AnimationMixer(this.scene);
        this.actions = this.clips.map(c => { const action = this.mixer.clipAction(c); action.setLoop(LoopOnce, 1); action.clampWhenFinished = true; return action; });
        const initialClip = clip ?? this.clips.find(c => c.name === "LumiWalk")?.name ?? this.clips[0].name;
        this.selectClip(initialClip, false);
        const started = performance.now();
        this.computeFraming();
        this.selectClip(initialClip, false);
        this.evaluatePose(0);
        this.sample(count, seed);
        if (stableBaseCount !== undefined) this.sampleOrder = progressiveSampleOrder(count, stableBaseCount);
        this.updateGeometry(stableBaseCount ?? count);
        this.preparationMs = performance.now() - started;
    }
    get duration() { return this.clips[this.clipIndex].duration; }
    get clipName() { return this.clips[this.clipIndex].name; }
    selectClip(name, update = true) {
        const index = this.clips.findIndex(c => c.name === name);
        if (index < 0) throw new TypeError("Animation clip not found.");
        this.mixer.stopAllAction(); this.clipIndex = index; this.action = this.actions[index];
        this.action.reset().play(); this.time = this.accumulator = this.pendingDelta = 0;
        if (update && this.model) { this.evaluatePose(0); this.updateGeometry(this.activeCount); }
    }
    rawPose(time) {
        this.action.reset().play();
        this.mixer.setTime(time);
        this.scene.updateMatrixWorld(true);
    }
    evaluatePose(time) {
        this.rawPose(time);
        if (this.lockRoot) for (const { node, delta } of this.drifts.get(this.clipName) ?? []) node.position.addScaledVector(delta, -time / this.duration);
        this.scene.updateMatrixWorld(true);
        for (const { mesh } of this.meshes) if (mesh.isSkinnedMesh) mesh.skeleton.update();
    }
    allVertices(callback) {
        for (const { mesh } of this.meshes) for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
            mesh.getVertexPosition(i, this.a).applyMatrix4(mesh.matrixWorld);
            if (!finite(this.a)) throw new TypeError("GLB deformed positions must be finite and bounded.");
            callback(this.a);
        }
    }
    computeFraming() {
        const initial = new Box3(); this.evaluatePose(0); this.allVertices(v => initial.expandByPoint(v));
        const radius = initial.getSize(this.a).length() / 2;
        if (!(radius > 1e-8)) throw new TypeError("GLB has no measurable surface.");
        for (const clip of this.clips) {
            this.selectClip(clip.name, false); this.rawPose(0);
            const starts = this.roots.map(node => node.position.clone());
            this.rawPose(clip.duration);
            const drift = [];
            this.roots.forEach((node, i) => {
                // One-shot pose changes (look/sleep) are not locomotion. Preserve
                // their hips and controls; only true roots or locomotion clips lock.
                if (node.isBone && !/root/i.test(node.name) && !/walk|run|glid|swim|fly/i.test(clip.name)) return;
                const delta = node.position.clone().sub(starts[i]);
                const parent = new Matrix3().setFromMatrix4(node.parent.matrixWorld);
                const world = delta.clone().applyMatrix3(parent); world.y = 0;
                delta.copy(world).applyMatrix3(parent.invert());
                // Remove net travel only. Periodic bob, sway and limb motion remain.
                if (world.length() > radius * 0.05) drift.push({ node, delta });
            });
            this.drifts.set(clip.name, drift);
        }
        if (this.asset.metadata.framing) {
            const f = this.asset.metadata.framing;
            this.center = new Vector3(...f.center); this.scale = f.scale; return;
        }
        const bounds = new Box3();
        for (const clip of this.clips) {
            this.selectClip(clip.name, false);
            for (let i = 0; i <= 8; i++) { this.evaluatePose(clip.duration * i / 8); this.allVertices(v => bounds.expandByPoint(v)); }
        }
        this.center = bounds.getCenter(new Vector3());
        this.scale = 1 / (bounds.getSize(this.a).length() * 0.5 * 1.08);
        this.asset.metadata.framing = { center: this.center.toArray(), scale: this.scale };
    }
    sample(count, seed) {
        const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
        const triangles = []; let total = 0;
        this.meshes.forEach(({ mesh }, meshIndex) => {
            const geometry = mesh.geometry, index = geometry.index;
            const size = index?.count ?? geometry.attributes.position.count;
            for (let j = 0; j < size; j += 3) {
                const indices = [0, 1, 2].map(k => index ? index.getX(j + k) : j + k);
                if (indices.some(v => !Number.isInteger(v) || v < 0 || v >= geometry.attributes.position.count)) throw new TypeError("GLB triangle index is out of bounds.");
                for (let k = 0; k < 3; k++) mesh.getVertexPosition(indices[k], [this.a, this.b, this.c][k]).applyMatrix4(mesh.matrixWorld);
                this.normal.subVectors(this.b, this.a).cross(this.c.clone().sub(this.a));
                const area = this.normal.length() / 2;
                if (!(area > 1e-12)) continue;
                total += area;
                const materialIndex = geometry.groups.find(g => j >= g.start && j < g.start + g.count)?.materialIndex ?? 0;
                const material = Array.isArray(mesh.material) ? mesh.material[materialIndex] : mesh.material;
                triangles.push({ meshIndex, indices: Object.freeze(indices), materialIndex, materialName: material?.name ?? "", end: total });
            }
        });
        if (!Number.isFinite(total) || !total) throw new TypeError("GLB has no valid triangle area.");
        this.samples = []; this.model = [];
        Object.assign(this.model, { dynamic: true, revision: 0, appearanceRevision: 0 });
        for (let id = 0; id < count; id++) {
            const target = (id + random()) / count * total;
            let lo = 0, hi = triangles.length - 1;
            while (lo < hi) { const mid = (lo + hi) >>> 1; if (target < triangles[mid].end) hi = mid; else lo = mid + 1; }
            const triangle = triangles[lo], u = Math.sqrt(random()), v = random();
            const sample = Object.freeze({ id, mesh: this.meshes[triangle.meshIndex].mesh, meshIndex: triangle.meshIndex,
                indices: triangle.indices, barycentric: Object.freeze([1 - u, u * (1 - v), u * v]),
                materialIndex: triangle.materialIndex, materialName: triangle.materialName });
            this.samples.push(sample);
            this.model.push({ id, animated: true, x: 0, y: 0, z: 0, normal: [0, 0, 1], opacity: 1,
                accent: sample.materialName === "LumiOrgans", brightness: 1, glow: 1 });
        }
        Object.freeze(this.samples);
    }
    vertex(meshIndex, index, out) {
        const cache = this.meshes[meshIndex], offset = index * 3;
        if (cache.stamps[index] !== this.revision) {
            cache.mesh.getVertexPosition(index, out).applyMatrix4(cache.mesh.matrixWorld);
            out.sub(this.center).multiplyScalar(this.scale);
            out.toArray(cache.positions, offset); cache.stamps[index] = this.revision;
        } else out.fromArray(cache.positions, offset);
        return out;
    }
    updateGeometry(count = this.activeCount, order = this.sampleOrder) {
        const start = performance.now(); this.activeCount = Math.min(this.model.length, count);
        this.revision++;
        for (let i = 0; i < this.activeCount; i++) {
            const id = order?.[i] ?? Math.floor(i * this.model.length / this.activeCount), sample = this.samples[id], p = this.model[id];
            const [a, b, c] = sample.indices, [wa, wb, wc] = sample.barycentric;
            this.vertex(sample.meshIndex, a, this.a); this.vertex(sample.meshIndex, b, this.b); this.vertex(sample.meshIndex, c, this.c);
            p.x = this.a.x * wa + this.b.x * wb + this.c.x * wc;
            p.y = this.a.y * wa + this.b.y * wb + this.c.y * wc;
            p.z = this.a.z * wa + this.b.z * wb + this.c.z * wc;
            this.b.sub(this.a); this.c.sub(this.a); this.normal.crossVectors(this.b, this.c).normalize().toArray(p.normal);
        }
        this.model.revision++; this.deformationMs = performance.now() - start;
    }
    setAppearance({ materialAccent = this.materialAccent, accentBrightness = this.accentBrightness, accentGlow = this.accentGlow } = {}) {
        if (typeof materialAccent !== "boolean" || ![accentBrightness, accentGlow].every(v => Number.isFinite(v) && v >= 0 && v <= 2)) throw new TypeError("Invalid material accents.");
        Object.assign(this, { materialAccent, accentBrightness, accentGlow });
        for (const point of this.model) {
            point.accent = materialAccent && this.samples[point.id].materialName === "LumiOrgans";
            point.brightness = point.accent ? accentBrightness : 1;
            point.glow = point.accent ? accentGlow : 1;
        }
        this.model.appearanceRevision++;
    }
    seek(time, count = this.activeCount, order = this.sampleOrder) {
        if (!Number.isFinite(time)) throw new TypeError("Invalid animation time.");
        this.time = clamp(time, 0, this.duration); this.accumulator = this.pendingDelta = 0;
        const start = performance.now(); this.evaluatePose(this.time); this.updateGeometry(count, order);
        this.deformationMs = performance.now() - start;
    }
    configure({ playing = this.playing, loop = this.loop, speed = this.speed, frequency = this.frequency, lockRoot = this.lockRoot } = {}) {
        if (![playing, loop, lockRoot].every(v => typeof v === "boolean") || !Number.isFinite(speed) || speed < 0 || speed > 3 || ![0, 15, 30, 60].includes(frequency)) throw new TypeError("Invalid animation playback settings.");
        const rootChanged = lockRoot !== this.lockRoot;
        Object.assign(this, { playing, loop, speed, frequency, lockRoot });
        if (rootChanged) this.seek(this.time);
    }
    get moving() { return !this.disposed && this.playing && this.speed > 0 && this.frequency > 0 && (this.loop || this.time < this.duration); }
    update(dt, count = this.activeCount, order = this.sampleOrder) {
        if (count !== this.activeCount && !this.sampleOrder) this.seek(this.time, count);
        if (this.moving && dt) {
            this.accumulator += dt;
            this.pendingDelta += dt;
            if (this.accumulator + 1e-8 >= 1 / this.frequency) {
                const phase = this.accumulator % (1 / this.frequency);
                const next = this.time + this.pendingDelta * this.speed;
                this.seek(this.loop ? next % this.duration : Math.min(next, this.duration), count, order);
                this.accumulator = phase;
                if (!this.loop && next >= this.duration) this.playing = false;
                return true;
            }
        }
        if (count !== this.activeCount) this.updateGeometry(count, order);
        return false;
    }
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.mixer?.stopAllAction(); this.mixer?.uncacheRoot(this.scene);
        const skeletons = new Set(); this.scene.traverse(o => { if (o.skeleton) skeletons.add(o.skeleton); });
        skeletons.forEach(s => s.dispose()); this.scene.removeFromParent(); this.asset.release();
        this.meshes.length = 0; this.model.length = 0; this.drifts.clear();
    }
}
