import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Ray, Vector3 } from "../vendor/three/r187/three.module.js";
import { pointLimit } from "../js/local/PointCloudProjection.js";
import { parseOBJ, sampleSurface, sampleSurfacePoints } from "../js/local/PointCloudSources.js";
import { decodeStaticCloud, encodeStaticCloud } from "../js/local/StaticPointCloud.js";

const retainedCount = 8000;
const middleCount = 10000;
const header = 8;
const record = 13;
const [sourceDir, outputDir] = process.argv.slice(2);
if (!sourceDir || !outputDir) throw new Error("Usage: node scripts/extend-two-man-job-clouds.mjs SOURCE_DIRECTORY NEW_OUTPUT_DIRECTORY");

function hackerGeometry(text) {
    const coordinates = text.split(/\r?\n/).filter(line => /^v[n]? /.test(line)).join("\n");
    return text.split(/^o /m).slice(1).flatMap(object => {
        const [name, ...lines] = object.split(/\r?\n/);
        const faces = lines.filter(line => line.startsWith("f ")).join("\n");
        return parseOBJ(`${coordinates}\n${faces}`).map(triangle => ({ ...triangle, name }));
    });
}

function infiltratorGeometry(text) {
    // Match the original local conversion without modifying the delivered OBJ.
    const clean = text.replace(/^f (245\/16\/134 243\/16\/134 330\/16\/134) 326\/16\/134\r?$/m, "f $1")
        .replace(/^f (331\/16\/211 328\/16\/133 275\/16\/133) 277\/16\/211\r?$/m, "f $1")
        .replace(/\/16\/211(?=\s|$)/g, "/16")
        .replace(/^vn -?0(?:\.0+)? -?0(?:\.0+)? -?0(?:\.0+)?[ \t]*\r?$/m, "vn 0 1 0");
    const pitch = -0.20, yaw = -1.05;
    const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const oriented = clean.replace(/^(v|vn) +([^ \t\r\n]+) +([^ \t\r\n]+) +([^ \t\r\n]+)[ \t]*\r?$/gm, (_, kind, x, y, z) => {
        const a = cx * y - sx * z, b = sx * y + cx * z;
        return `${kind} ${[cy * x + sy * b, a, -sy * x + cy * b].map(n => n.toFixed(8)).join(" ")}`;
    });
    return parseOBJ(oriented);
}

function surfaceWeights(triangles) {
    const faces = triangles.map(triangle => triangle.positions.map(p => new Vector3(...p)));
    const axes = [new Vector3(1, 0, 0), new Vector3(-1, 0, 0), new Vector3(0, 1, 0),
        new Vector3(0, -1, 0), new Vector3(0, 0, 1), new Vector3(0, 0, -1)];
    const ray = new Ray(), hit = new Vector3(), origin = new Vector3(), normal = new Vector3();
    const areaByPart = new Map();
    let shieldedArea = 0;
    let displays = 0;
    const weights = new Map(triangles.map((triangle, index) => {
        const [a, b, c] = faces[index];
        normal.subVectors(b, a).cross(new Vector3().subVectors(c, a));
        const area = normal.length() / 2;
        normal.normalize();
        areaByPart.set(triangle.name, (areaByPart.get(triangle.name) ?? 0) + area);
        const exposed = axes.some(axis => normal.dot(axis) > 0.1 && [a, b, c].some(corner => {
            origin.copy(a).add(b).add(c).multiplyScalar(0.2).addScaledVector(corner, 0.4);
            ray.origin.copy(origin).addScaledVector(axis, 0.00001);
            ray.direction.copy(axis);
            return !faces.some(([p, q, r], other) => other !== index && ray.intersectTriangle(p, q, r, false, hit));
        }));
        if (!exposed) shieldedArea += area;

        const monitor = triangle.name === "SM_Prop_Computer_Monitor_05";
        if (monitor && normal.z > 0.99 && [a, b, c].every(p => Math.abs(p.z - 0.01857) < 0.00002)) {
            displays++;
            return [triangle, 7];
        }
        if (monitor && normal.z > 0.15 && [a, b, c].every(p => p.y > 0.13 && p.z > 0.017)) return [triangle, 4];
        const part = triangle.name;
        const priority = part === "SM_Prop_Computer_Mouse_01" ? 6 : part === "SM_Prop_Computer_Keyboard_01" ? 3 : 1;
        return [triangle, priority * (exposed ? 1 : 0.15)];
    }));
    if (displays !== 6) throw new Error("Unexpected Hacker monitor geometry.");
    console.log("Hacker surface area", Object.fromEntries(areaByPart), "shielded area by cardinal probes", shieldedArea);
    return triangle => weights.get(triangle);
}

function originalFrame(triangles, baseCount) {
    const points = sampleSurfacePoints(triangles, baseCount, 14);
    const center = ["x", "y", "z"].map(axis => {
        const values = points.map(point => point[axis]);
        return (Math.min(...values) + Math.max(...values)) / 2;
    });
    const radius = Math.max(...points.map(p => Math.hypot(p.x - center[0], p.y - center[1], p.z - center[2])));
    return { center, radius };
}

async function extend(name, triangles, baseCount, weight) {
    const original = await readFile(join(sourceDir, `${name}.dopc`));
    const source = decodeStaticCloud(new Uint8Array(original).buffer);
    if (source.model.length < retainedCount) throw new Error(`${name} needs the previous 8,000-point asset.`);
    const regenerated = Buffer.from(encodeStaticCloud(sampleSurface(triangles, baseCount, 14)));
    if (!regenerated.subarray(header).equals(original.subarray(header, regenerated.length))) {
        throw new Error(`${name} OBJ or its original sampling frame changed.`);
    }
    const { center, radius } = originalFrame(triangles, baseCount);
    const extras = pointLimit - retainedCount;
    const seen = new Set(source.model.slice(0, retainedCount).map(p => [p.x, p.y, p.z].map(n => Math.round(n * 32767)).join()));
    const candidates = sampleSurfacePoints(triangles, extras + 128, 16, { weight, even: true }).flatMap(p => {
        const xyz = [p.x, p.y, p.z].map((v, i) => (v - center[i]) / radius);
        const key = xyz.map(n => Math.round(n * 32767)).join();
        if (Math.hypot(...xyz) > 1.0009 || seen.has(key)) return [];
        seen.add(key);
        const len = Math.hypot(...p.normal);
        return [{ ...p, x: xyz[0], y: xyz[1], z: xyz[2], normal: p.normal.map(n => n / len) }];
    });
    if (candidates.length < extras) throw new Error(`Too few distinct additions for ${name}.`);
    const samples = Array.from({ length: extras }, (_, i) => candidates[Math.floor((i + 0.5) * candidates.length / extras)]);
    const first = middleCount - retainedCount;
    const prefix = new Set(Array.from({ length: first }, (_, i) => Math.floor((i + 0.5) * extras / first)));
    const extra = Buffer.from(encodeStaticCloud([...samples.filter((_, i) => prefix.has(i)), ...samples.filter((_, i) => !prefix.has(i))]));
    const output = Buffer.concat([original.subarray(0, header + retainedCount * record), extra.subarray(header)]);
    output.writeUInt16LE(pointLimit, 6);
    const { model } = decodeStaticCloud(new Uint8Array(output).buffer);
    if (name === "hacker") {
        const onDisplay = point => Math.abs(point.z * radius + center[2] - 0.01857) < 0.001 && point.normal[2] > 0.99;
        console.log("Hacker display samples", [retainedCount, middleCount, pointLimit].map(n => model.slice(0, n).filter(onDisplay).length));
    }
    await writeFile(join(outputDir, `${name}.dopc`), output, { flag: "wx" });
    console.log(name, model.length, output.length);
}

const hacker = hackerGeometry(await readFile(join(sourceDir, "pc.obj"), "utf8"));
const infiltrator = infiltratorGeometry(await readFile(join(sourceDir, "pistol.obj"), "utf8"));
await extend("hacker", hacker, 4800, surfaceWeights(hacker));
await extend("infiltrator", infiltrator, 3600);
