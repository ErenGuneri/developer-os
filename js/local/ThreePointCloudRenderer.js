import {
    BufferAttribute, BufferGeometry, Camera, DynamicDrawUsage, GLSL3, Matrix3, Points,
    RawShaderMaterial, Scene, Vector2, Vector3, WebGLRenderer, Group, AmbientLight,
    DirectionalLight, PerspectiveCamera, OrthographicCamera
} from "../../vendor/three/r187/three.module.js";
import { rotationMatrix } from "./PointCloudProjection.js";

const vertexShader = `
precision highp float;
in vec3 position;
in vec3 sourceNormal;
in vec4 appearance;
in vec3 sourceColor;
in vec2 materialStyle;
in vec3 sourceGlow;
in vec3 resolvedStyle;
uniform mat3 rotation;
uniform vec2 viewport;
uniform vec3 baseColor, accentColor;
uniform float focal, distance, nearPlane, radius, dpr, pointLimit;
uniform float brightness, opacity, glowRadius, glowIntensity;
uniform bool perspective, sizeByDepth, depthShading, lighting, frontOnly;
uniform bool animatedColors, resolved;
out vec3 bodyColor, haloColor;
out float alpha, bodyRadius, spriteRadius, haloRadius, haloAlpha;
void main() {
    vec3 p = rotation * position;
    float depth = distance - p.z;
    vec3 normal = rotation * sourceNormal;
    bool hasNormal = dot(normal, normal) > 0.0;
    vec2 offset = p.xy * focal / (perspective ? max(depth, nearPlane) : distance);
    if (depth <= nearPlane || any(greaterThan(abs(offset), viewport * 0.5)) ||
        (frontOnly && hasNormal && (perspective ? dot(vec3(-p.xy, depth), normal) : normal.z) <= 0.0)) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 1.0;
        return;
    }
    float cue = clamp((p.z + 1.0) * 0.5, 0.0, 1.0);
    float shade = depthShading ? mix(0.35, 1.0, cue) * mix(0.57, 1.0, cue) : 1.0;
    float light = lighting && hasNormal ? 0.46 + 0.54 * max(0.0, dot(normal, vec3(-0.36, 0.48, 0.8))) : 1.0;
    alpha = min(1.0, (resolved ? 1.0 : opacity * brightness) * appearance.x * shade * light * materialStyle.x);
    bodyColor = appearance.z > 0.5 ? sourceColor : mix(baseColor, accentColor, appearance.y);
    haloColor = resolved ? sourceGlow : (animatedColors ? bodyColor : accentColor);
    bodyRadius = (resolved ? resolvedStyle.x : radius) * (perspective && sizeByDepth ? clamp(distance / depth, 0.35, 2.2) : 1.0) * dpr;
    haloAlpha = resolved ? (resolvedStyle.y > 0.0 ? resolvedStyle.z : 0.0) : glowIntensity * mix(0.35, 1.0, appearance.y) * materialStyle.y;
    haloRadius = min(pointLimit * 0.5, bodyRadius + (resolved ? resolvedStyle.y : glowRadius) * dpr);
    spriteRadius = min(pointLimit * 0.5, max(1.0, (haloAlpha > 0.0 ? haloRadius : bodyRadius) + 1.0));
    gl_PointSize = spriteRadius * 2.0;
    gl_Position = vec4(offset * 2.0 / viewport, 0.0, 1.0);
}`;

const fragmentShader = `
precision highp float;
in vec3 bodyColor, haloColor;
in float alpha, bodyRadius, spriteRadius, haloRadius, haloAlpha;
uniform vec3 accentColor;
out vec4 outputColor;
void main() {
    if (alpha < 0.001) discard;
    float distance = length(gl_PointCoord * 2.0 - 1.0) * spriteRadius;
    float body = (1.0 - smoothstep(bodyRadius - 0.5, bodyRadius + 0.5, distance)) * alpha;
    float g = distance / haloRadius;
    float ramp = g < 0.3 ? mix(0.45, 0.15, g / 0.3) : 0.15 * max(0.0, (1.0 - g) / 0.7);
    float halo = ramp * alpha * haloAlpha * (1.0 - body);
    float combined = body + halo;
    if (combined < 0.001) discard;
    outputColor = vec4((bodyColor * body + haloColor * halo) / combined, combined);
}`;

const contextLimit = 4;
let activeContexts = 0;
export const activePointCloudContexts = () => activeContexts;
const rgb = (target, hex) => {
    const value = Number.parseInt(hex.slice(1), 16);
    return target.set((value >>> 16) / 255, (value >>> 8 & 255) / 255, (value & 255) / 255);
};
const controls = ["distance", "radius", "brightness", "opacity", "glowRadius", "glowIntensity", "sizeByDepth", "depthShading", "lighting", "frontOnly"];

export class ThreePointCloudRenderer {
    constructor(canvas, onLoss = () => {}, { readback = false, requireAcceleration = false } = {}) {
        if (activeContexts >= contextLimit) throw new Error("Point cloud WebGL context budget reached.");
        const context = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: true, stencil: false,
            premultipliedAlpha: true, preserveDrawingBuffer: readback, failIfMajorPerformanceCaveat: requireAcceleration,
            powerPreference: "default" });
        if (!context) throw new Error(requireAcceleration ? "Accelerated WebGL 2 unavailable." : "WebGL 2 unavailable.");
        this.canvas = canvas;
        try {
            this.renderer = new WebGLRenderer({ canvas, context, alpha: true });
        } catch (error) {
            context.getExtension("WEBGL_lose_context")?.loseContext();
            throw error;
        }
        activeContexts++;
        this.lossListener = onLoss;
        canvas.addEventListener("webglcontextlost", onLoss);
        this.renderer.setClearColor(0, 0);
        this.renderer.debug.onShaderError = () => { this.shaderFailed = true; };
        this.scene = new Scene();
        this.camera = new Camera();
        this.matrix = new Float64Array(9);
        this.lastOrientation = [NaN, NaN, NaN];
        this.uniforms = Object.fromEntries([...controls, "focal", "nearPlane", "perspective", "dpr", "resolved", "animatedColors"].map(key => [key, { value: 0 }]));
        Object.assign(this.uniforms, {
            rotation: { value: new Matrix3() }, viewport: { value: new Vector2() },
            baseColor: { value: new Vector3() }, accentColor: { value: new Vector3() },
            pointLimit: { value: context.getParameter(context.ALIASED_POINT_SIZE_RANGE)[1] }
        });
        this.material = new RawShaderMaterial({ glslVersion: GLSL3, uniforms: this.uniforms, vertexShader, fragmentShader,
            transparent: true, depthTest: false, depthWrite: false });
        this.material.defaultAttributeValues.materialStyle = [1, 1];
        this.material.defaultAttributeValues.sourceGlow = [0,0,0];
        this.material.defaultAttributeValues.resolvedStyle = [1,0,0];
        this.points = new Points(new BufferGeometry(), this.material);
        this.points.frustumCulled = false;
        this.scene.add(this.points);
    }

    upload(model, count) {
        if (this.model === model && this.count === count) return;
        this.model = model; this.count = count;
        this.activeCount = undefined;
        this.points.geometry.dispose();
        const geometry = this.points.geometry = new BufferGeometry();
        const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3);
        const appearance = new Float32Array(count * 4), colors = new Float32Array(count * 3);
        const rgbValue = new Vector3();
        this.order = new Array(count);
        this.depths = new Float64Array(count);
        this.compare = (a, b) => this.depths[a] - this.depths[b] || a - b;
        for (let i = 0; i < count; i++) {
            const point = model[Math.floor(i * model.length / count)], j = i * 3, q = i * 4;
            positions[j] = point.x; positions[j + 1] = point.y; positions[j + 2] = point.z;
            if (point.normal) normals.set(point.normal, j);
            appearance[q] = point.opacity; appearance[q + 1] = Number(point.accent); appearance[q + 2] = Number(Boolean(point.color));
            if (point.color) rgb(rgbValue, point.color).toArray(colors, j);
            this.order[i] = i;
        }
        geometry.setAttribute("position", new BufferAttribute(positions, 3));
        geometry.setAttribute("sourceNormal", new BufferAttribute(normals, 3));
        geometry.setAttribute("appearance", new BufferAttribute(appearance, 4));
        geometry.setAttribute("sourceColor", new BufferAttribute(colors, 3));
        if (model.dynamic) {
            geometry.attributes.position.setUsage(DynamicDrawUsage);
            geometry.attributes.sourceNormal.setUsage(DynamicDrawUsage);
            geometry.attributes.appearance.setUsage(DynamicDrawUsage);
            geometry.setAttribute("materialStyle", new BufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage));
            if(model.resolvedAppearance) {
                geometry.attributes.sourceColor.setUsage(DynamicDrawUsage);
                geometry.setAttribute("sourceGlow",new BufferAttribute(new Float32Array(count*3),3).setUsage(DynamicDrawUsage));
                geometry.setAttribute("resolvedStyle",new BufferAttribute(new Float32Array(count*3),3).setUsage(DynamicDrawUsage));
            }
        }
        this.modelRevision = this.appearanceRevision = -1;
        this.index = new BufferAttribute(Uint16Array.from(this.order), 1).setUsage(DynamicDrawUsage);
        this.sorted = false;
        this.sortValid = false;
    }

    updateDynamic(model, count) {
        this.bufferUpdateMs = 0;
        if (!model.dynamic) return;
        const start = performance.now(), attributes = this.points.geometry.attributes;
        if (this.modelRevision !== model.revision) {
            for (let i = 0; i < count; i++) {
                const p = model[model.presentation ? i : Math.floor(i * model.length / count)], j = i * 3;
                attributes.position.array[j] = p.x; attributes.position.array[j + 1] = p.y; attributes.position.array[j + 2] = p.z;
                attributes.sourceNormal.array.set(p.normal, j);
            }
            attributes.position.needsUpdate = attributes.sourceNormal.needsUpdate = true;
            if(model.presentation) for(const key of ["position","sourceNormal"]) { attributes[key].clearUpdateRanges(); attributes[key].addUpdateRange(0,count*3); }
            this.modelRevision = model.revision; this.sortValid = false;
        }
        if (this.appearanceRevision !== model.appearanceRevision) {
            for (let i = 0; i < count; i++) {
                const p = model[model.presentation ? i : Math.floor(i * model.length / count)], j = i * 4;
                attributes.appearance.array[j] = p.opacity * (p.participation ?? 1); attributes.appearance.array[j + 1] = Number(p.accent);
                attributes.materialStyle.array[i * 2] = p.brightness ?? 1;
                attributes.materialStyle.array[i * 2 + 1] = p.glow ?? 1;
                if(model.resolvedAppearance) {
                    attributes.appearance.array[j+2]=1;
                    attributes.sourceColor.array.set(p.rgb,i*3); attributes.sourceGlow.array.set(p.glowRGB,i*3);
                    attributes.resolvedStyle.array[i*3]=p.radius; attributes.resolvedStyle.array[i*3+1]=p.glowRadius; attributes.resolvedStyle.array[i*3+2]=p.glow;
                }
            }
            attributes.appearance.needsUpdate = attributes.materialStyle.needsUpdate = true;
            if(model.resolvedAppearance) for(const key of ["sourceColor","sourceGlow","resolvedStyle"]) attributes[key].needsUpdate=true;
            if(model.presentation) for(const key of ["appearance","materialStyle","sourceColor","sourceGlow","resolvedStyle"]) {
                const a=attributes[key];a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize);
            }
            this.appearanceRevision = model.appearanceRevision;
        }
        this.bufferUpdateMs = performance.now() - start;
    }

    draw(model, rotation, settings, width, height, dpr) {
        if (this.renderer.getContext().isContextLost()) throw new Error("WebGL context lost.");
        const count = Math.min(model.length, model.presentation ? model.activeCount : settings.count);
        const submitted = model.resolvedAppearance || settings.opacity && settings.brightness ? count : 0;
        this.upload(model, model.presentation ? model.length : count);
        this.updateDynamic(model, count);
        if(this.activeCount!==count) {
            this.activeCount=count;this.order.length=count;for(let i=0;i<count;i++)this.order[i]=i;this.sortValid=false;
        }
        const m = this.matrix;
        const previous = this.lastOrientation;
        if (rotation.x !== previous[0] || rotation.y !== previous[1] || rotation.z !== previous[2]) {
            rotationMatrix(rotation.x, rotation.y, rotation.z, m);
            this.uniforms.rotation.value.set(...m);
            previous[0] = rotation.x; previous[1] = rotation.y; previous[2] = rotation.z;
            this.sortValid = false;
        }
        const geometry = this.points.geometry;
        geometry.setDrawRange(0, submitted);
        if (submitted && settings.depthSort && !this.sortValid) {
            const positions = geometry.attributes.position.array;
            for (let i = 0, j = 0; i < count; i++, j += 3) {
                this.depths[i] = m[6] * positions[j] + m[7] * positions[j + 1] + m[8] * positions[j + 2];
            }
            this.order.sort(this.compare);
            this.index.array.set(this.order);
            this.index.needsUpdate = true;
            this.sortValid = true;
        }
        if (this.sorted !== settings.depthSort) {
            // Keep one index attribute attached for its entire GPU lifetime once used.
            // Source-order mode then restores sequential indices in place.
            if (!geometry.index) geometry.setIndex(this.index);
            if (!settings.depthSort) {
                for (let i = 0; i < count; i++) this.index.array[i] = i;
                this.index.needsUpdate = true;
                this.sortValid = false;
            }
            this.sorted = settings.depthSort;
        }
        if (width !== this.width || height !== this.height || dpr !== this.dpr) {
            this.width = width; this.height = height; this.dpr = dpr;
            this.renderer.setSize(Math.max(1, Math.round(width * dpr)), Math.max(1, Math.round(height * dpr)), false);
        }
        const u = this.uniforms;
        for (const key of controls) u[key].value = settings[key];
        if (settings.glowRadius === 0) u.glowIntensity.value = 0;
        u.focal.value = Math.min(width, height) * 0.44 / Math.tan(settings.fov * Math.PI / 360) * settings.zoom;
        u.nearPlane.value = settings.near;
        u.perspective.value = settings.projection === "perspective";
        u.resolved.value=Boolean(model.resolvedAppearance);u.animatedColors.value=Boolean(model.dynamic);
        u.dpr.value = dpr;
        u.viewport.value.set(width, height);
        if (this.base !== settings.baseColor) { this.base = settings.baseColor; rgb(u.baseColor.value, this.base); }
        if (this.accent !== settings.accentColor) { this.accent = settings.accentColor; rgb(u.accentColor.value, this.accent); }
        this.renderer.render(this.scene, this.camera);
        if (this.shaderFailed) throw new Error("Point cloud shader failed to compile.");
        return submitted;
    }

    drawMesh(source, rotation, settings, width, height, dpr) {
        if (!this.meshScene) {
            this.meshScene = new Scene(); this.meshRoot = new Group(); this.meshNormalization = new Group();
            this.meshRoot.add(this.meshNormalization);
            const light = new DirectionalLight(0xffffff, 2); light.position.set(-2, 3, 4);
            this.meshScene.add(this.meshRoot, new AmbientLight(0xffffff, 1.5), light);
            this.perspectiveCamera = new PerspectiveCamera(); this.orthographicCamera = new OrthographicCamera();
        }
        if (width !== this.width || height !== this.height || dpr !== this.dpr) {
            this.width = width; this.height = height; this.dpr = dpr;
            this.renderer.setSize(Math.max(1, Math.round(width * dpr)), Math.max(1, Math.round(height * dpr)), false);
        }
        const perspective = settings.projection === "perspective";
        const camera = perspective ? this.perspectiveCamera : this.orthographicCamera;
        if (perspective) {
            camera.fov = settings.fov; camera.aspect = width / height;
            camera.zoom = 0.88 * Math.min(width, height) / height * settings.zoom;
        } else {
            const scale = Math.min(width, height) * 0.44 / Math.tan(settings.fov * Math.PI / 360) * settings.zoom / settings.distance;
            camera.left = -width / (2 * scale); camera.right = -camera.left;
            camera.top = height / (2 * scale); camera.bottom = -camera.top;
        }
        camera.near = settings.near; camera.far = 100; camera.position.set(0, 0, settings.distance); camera.updateProjectionMatrix();
        this.meshRoot.rotation.set(rotation.x, rotation.y, rotation.z, "ZYX");
        this.meshNormalization.scale.setScalar(source.scale);
        this.meshNormalization.position.copy(source.center).multiplyScalar(-source.scale);
        this.meshNormalization.add(source.scene);
        try { this.renderer.render(this.meshScene, camera); }
        finally { this.meshNormalization.remove(source.scene); source.scene.updateMatrixWorld(true); }
        this.bufferUpdateMs = 0;
        return Math.min(source.model.length, settings.count);
    }

    get drawCalls() { return this.renderer.info.render.calls; }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.canvas.removeEventListener("webglcontextlost", this.lossListener);
        this.scene.remove(this.points);
        this.points.geometry.dispose();
        this.material.dispose();
        this.meshScene?.clear();
        if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss();
        this.renderer.dispose();
        this.canvas.width = this.canvas.height = 0;
        activeContexts--;
    }
}
