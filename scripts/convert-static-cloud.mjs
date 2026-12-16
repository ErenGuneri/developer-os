import { readFile, stat, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";
import { LoadingManager, Matrix3, Vector3 } from "../vendor/three/r187/three.module.js";
import { GLTFLoader } from "../vendor/three/r187/addons/loaders/GLTFLoader.js";
import { animatedAssetLimits, validateGLB } from "../js/local/GLBValidation.js";
import { parseOBJ, pointCloudLimits, sampleSurface } from "../js/local/PointCloudSources.js";
import { encodeStaticCloud } from "../js/local/StaticPointCloud.js";

export async function staticGLBTriangles(bytes) {
    const glb = validateGLB(bytes);
    if (glb.animations?.length || glb.skins?.length) throw new TypeError("Export a static scene without animations or skins.");
    const manager = new LoadingManager();
    manager.setURLModifier(() => { throw new TypeError("External GLB resources are disabled."); });
    const { scene } = await new GLTFLoader(manager).parseAsync(bytes, "");
    scene.updateMatrixWorld(true);
    const triangles = [];
    const vector = new Vector3(), normalMatrix = new Matrix3();
    scene.traverse(mesh => {
        if (!mesh.isMesh) return;
        const { position, normal } = mesh.geometry.attributes;
        const index = mesh.geometry.index;
        const corners = index?.count ?? position.count;
        if (triangles.length + corners / 3 > pointCloudLimits.triangles) throw new RangeError("Scene exceeds the triangle budget.");
        normalMatrix.getNormalMatrix(mesh.matrixWorld);
        const winding = mesh.matrixWorld.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
        for (let first = 0; first < corners; first += 3) {
            const ids = winding.map(i => index ? index.getX(first + i) : first + i);
            const positions = ids.map(i => vector.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray());
            const normals = normal && ids.map(i => vector.fromBufferAttribute(normal, i).applyNormalMatrix(normalMatrix).toArray());
            triangles.push({ positions, normals });
        }
    });
    return triangles;
}

export async function convertStaticCloud(input, output, count = 4000, seed = 14) {
    const extension = extname(input).toLowerCase();
    if (![".obj", ".glb"].includes(extension) || extname(output).toLowerCase() !== ".dopc") {
        throw new TypeError("Use OBJ or GLB input and a .dopc output.");
    }
    const limit = extension === ".obj" ? pointCloudLimits.bytes : animatedAssetLimits.bytes;
    if ((await stat(input)).size > limit) throw new RangeError("Input exceeds the geometry byte budget.");
    const bytes = await readFile(input);
    const triangles = extension === ".obj" ? parseOBJ(bytes.toString("utf8")) :
        await staticGLBTriangles(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const cloud = encodeStaticCloud(sampleSurface(triangles, count, seed));
    await writeFile(output, new Uint8Array(cloud), { flag: "wx" });
    return cloud.byteLength;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    try {
        const [input, output, count = "4000", seed = "14", extra] = process.argv.slice(2);
        if (!input || !output || extra !== undefined) throw new Error("Usage: node scripts/convert-static-cloud.mjs INPUT OUTPUT.dopc [POINTS] [SEED]");
        const written = await convertStaticCloud(input, output, Number(count), Number(seed));
        console.log(`${output} (${written} bytes)`);
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
