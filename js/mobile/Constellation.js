const tau = Math.PI * 2;
const pitchLimit = Math.PI * 0.37;
const childScale = 0.16;
const defaultFov = 42 * Math.PI / 180;

// Positive Y points down on the initial screen. Positive Z faces the viewer.
const rootAnchors = [
    [-0.74, -0.6, 0.64], [0.43, -0.94, -0.85], [0.85, -0.23, 0.2],
    [-0.94, 0.2, -0.48], [0.7, 0.58, 0.48], [-0.53, 0.90, -0.2]
];
const projectAnchors = [[-0.73, -0.62, 0.54], [0.84, -0.49, -0.82], [0.49, 0.82, 0.25]];

const portfolioAnchors = [
    [-0.69, -0.88, 0.32], [0.75, -0.99, -0.38], [0, 0.93, -0.12],
    [-0.87, -0.48, -0.18], [0.83, -0.45, 0.11],
    [-0.75, 0.4, 0.16], [0.82, 0.45, -0.21]
];
const widePortfolio = [
    [-0.3, -0.82], [0.34, -0.94], [0, 0.92],
    [-0.96, -0.55], [0.9, -0.59],
    [-0.84, 0.52], [0.92, 0.59]
];
export const spatialAnchor = (index, count) => {
    const anchors = count === 3 ? projectAnchors : count === 7 ? portfolioAnchors : rootAnchors;
    return anchors[index];
};
export const spatialPose = () => ({ x: 0, y: 0, z: 0, depth: 0, scale: 1, visible: true });

const lerp = (a, b, t) => a + (b - a) * t;
const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const facingScale = scale => Math.max(0.78, Math.min(1.28, scale));

export function turn(level, yaw, pitch) {
    const nextPitch = level.pitch + pitch;
    level.yaw = (level.yaw + yaw + tau) % tau;
    level.pitch = Math.max(-pitchLimit, Math.min(pitchLimit, nextPitch));
    if (level.pitch !== nextPitch) level.pitchVelocity = 0;
}

export function positionConstellation(level, settings, reduced) {
    const short = Math.min(level.width, level.height);
    const framing = 2.6 * Math.tan(defaultFov / 2);
    const width = Math.min(340, Math.max(24, level.cx - (level.origin ? 68 : 55)));
    const height = Math.min(300, Math.max(12, level.cy - level.hudHeight - level.size * 0.56));
    const float = reduced ? 0 : settings.amplitude * Math.min(1, height / 95);
    const wide = level.nodes.length === portfolioAnchors.length && level.width > level.height;
    for (const [index, node] of level.nodes.entries()) {
        const [a, b] = wide ? widePortfolio[index] : node.xyz;
        const c = node.xyz[2];
        const t = level.time + node.phase;
        node.world.x = a * width * framing * settings.constellationWidth + float * Math.sin(t * 0.83);
        node.world.y = b * height * framing * settings.constellationHeight + float * Math.cos(t * 0.68);
        node.world.z = c * short * 0.32 * settings.depthSpread +
            (reduced ? 0 : settings.depthFloat) * Math.sin(t * 0.91);
    }
}

export class ConstellationCamera {
    configure(level, settings, p = 0, child = null, boot = null) {
        const short = Math.min(level.width, level.height);
        const distance = short * 1.3 * settings.cameraDistance;
        const anchor = child?.origin.world;
        const yaw = child ? level.yaw + angleDelta(level.yaw, child.yaw) * p : level.yaw + (boot?.yaw ?? 0);
        const pitch = child ? lerp(level.pitch, child.pitch, p) : level.pitch + (boot?.pitch ?? 0);
        this.cosY = Math.cos(yaw);
        this.sinY = Math.sin(yaw);
        this.cosP = Math.cos(pitch);
        this.sinP = Math.sin(pitch);
        this.distance = distance * childScale ** p * (boot?.cameraScale ?? 1);
        this.focal = short / (2 * Math.tan(settings.cameraFov * Math.PI / 360));
        this.tx = (anchor?.x ?? 0) * p;
        this.ty = (anchor?.y ?? 0) * p;
        this.tz = (anchor?.z ?? 0) * p;
        this.cx = level.cx;
        this.cy = child ? lerp(level.cy, child.cy, p) : (boot?.y ?? level.cy);
        this.near = this.distance * 0.15;
        this.reference = distance / this.focal;
        this.framingDistance = distance;
    }

    project(out, x, y, z, localScale) {
        const dx = x - this.tx, dy = y - this.ty, dz = z - this.tz;
        const side = this.cosY * dx - this.sinY * dz;
        const forward = this.sinY * dx + this.cosY * dz;
        const viewY = this.cosP * dy - this.sinP * forward;
        const depth = this.distance - (this.sinP * dy + this.cosP * forward);
        const perspective = this.focal / Math.max(this.near, depth);
        out.x = this.cx + side * perspective;
        out.y = this.cy + viewY * perspective;
        out.depth = depth;
        out.range = Math.hypot(dx, dy, dz) / this.distance;
        out.scale = perspective * this.reference * localScale;
        out.visible = depth > this.near;
    }

    level(level, anchor = null, boot = null) {
        const x = anchor?.x ?? 0, y = anchor?.y ?? 0, z = anchor?.z ?? 0;
        const scale = anchor ? childScale : 1;
        this.project(level.projection, x, y, z, scale);
        for (const [index, node] of level.nodes.entries()) {
            const spread = boot?.nodes[index].spread ?? 1;
            this.project(node.projection, x + scale * node.world.x * spread, y + scale * node.world.y * spread,
                z + scale * node.world.z * spread, scale);
            node.x = node.projection.x;
            node.y = node.projection.y;
        }
    }

    packet(out, world, t, anchor) {
        const scale = anchor ? childScale : 1;
        this.project(out, (anchor?.x ?? 0) + world.x * t * scale,
            (anchor?.y ?? 0) + world.y * t * scale, (anchor?.z ?? 0) + world.z * t * scale, scale);
    }
}
