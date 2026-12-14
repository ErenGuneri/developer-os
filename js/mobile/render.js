import { facingScale, spatialPose } from "./Constellation.js";

const tau = Math.PI * 2;
const dash = [1.5, 5];
const solid = [];

const packet = spatialPose();

function place(button, x, y, scale) {
    button.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${scale})`;
}

function link(ctx, level, node, x, y, dx, dy, settings, reduced, active, visibility, radius, accent,
    camera = null, origin = null, coreRadius = level.core * 0.65, ignition = null, flow = 1) {
    const world = node.world;
    const length = camera ? Math.hypot(world.x, world.y, world.z) / camera.reference : Math.hypot(dx, dy);
    const pulse = 0.88 + 0.12 * Math.sin(level.time * 1.8 + node.phase);
    ctx.globalAlpha = visibility * settings.opacity * pulse;
    ctx.strokeStyle = "#eee";
    ctx.beginPath();
    ctx.moveTo(x, y);
    const extent = ignition?.extent ?? 1;
    ctx.lineTo(x + dx * extent, y + dy * extent);
    ctx.stroke();
    const tint = ignition ? ignition.tint * (active ? 1 : 0.52) : Number(active);
    if (tint) {
        ctx.strokeStyle = settings.accent;
        ctx.globalAlpha = visibility * settings.intensity * tint;
        ctx.stroke();
    }
    if (ignition?.pulse) {
        camera.packet(packet, world, Math.min(extent, ignition.signal) * ignition.spread, origin);
        if (packet.visible) {
            ctx.globalAlpha = visibility * settings.brightness * settings.intensity * ignition.pulse;
            accent.draw(ctx, packet.x, packet.y, facingScale(packet.scale));
        }
    }
    if (reduced || !flow || !settings.frequency || !settings.brightness) return;
    const gap = Math.max(length / 14, settings.packetSpeed / settings.frequency);
    const offset = (level.signal + node.phase) % 1;
    ctx.globalAlpha = visibility * settings.brightness * settings.intensity * flow;
    for (let d = offset * gap; d < length; d += gap) {
        const t = d / length;
        if (camera) {
            camera.packet(packet, world, t, origin);
            if (!packet.visible || Math.hypot(packet.x - x, packet.y - y) < coreRadius ||
                Math.hypot(packet.x - x - dx, packet.y - y - dy) < radius) continue;
        } else {
            if (d < coreRadius || d > length - radius) continue;
            packet.x = x + dx * t;
            packet.y = y + dy * t;
        }
        accent.draw(ctx, packet.x, packet.y, camera ? facingScale(packet.scale) : 1);
    }
}

// The SVG and the cloud share a center and scale even during a docked return.
export function drawHub(level) {
    place(level.hub, level.cx, level.cy, level.detail?.scale ?? 1);
}

// Local -> screen projection is shared by the DOM, hit regions and Canvas.
// A promoted button is only placed once, as the hub of the incoming branch.
export function drawLevel(ctx, level, settings, reduced, selected, accent, camera = null, outgoing = false) {
    const { hub, nodes, article } = level;
    const x = camera ? (outgoing ? camera.parentX : camera.x) : level.cx;
    const y = camera ? (outgoing ? camera.parentY : camera.y) : level.cy;
    const scale = camera ? (outgoing ? camera.zoom : camera.expansion) : 1;
    const symbols = Math.min(2, scale);
    const links = camera ? (outgoing ? camera.links : scale) : 1;
    const labels = camera ? (outgoing ? Math.max(0, 1 - camera.p * 3) : camera.detail) : 1;
    const size = camera && !outgoing ? camera.diameter : level.detail?.diameter ?? level.core * 2 * symbols;
    if (camera || hub.style.width !== size + "px") {
        hub.style.width = hub.style.height = size + "px";
    }
    if (camera) place(hub, x, y, 1);
    else drawHub(level);
    accent.outline(hub, size);
    hub.style.visibility = hub.style.zIndex = hub.style.opacity = "";
    if (level.status) level.status.style.zIndex = "";
    adornHub(level, x, y, size, labels, camera?.p, outgoing);
    if (article) return;
    if (scale > 0) {
        ctx.save();
        ctx.globalAlpha = 0.3 * links;
        ctx.strokeStyle = "#ccc";
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.ellipse(x, y, level.rx * scale, level.ry * scale, 0, 0, tau);
        ctx.stroke();
        ctx.setLineDash(solid);
    }
    for (const node of nodes) {
        const dx = (node.x - level.cx) * scale, dy = (node.y - level.cy) * scale;
        const active = node === selected || (!selected && node === nodes[0]);
        const button = node.button;
        if (scale > 0) {
            link(ctx, level, node, x, y, dx, dy, settings, reduced, active, links, level.size * symbols / 2, accent);
        }
        if (outgoing && node === selected) continue;
        button.classList.toggle("highlight", active);
        button.style.visibility = button.style.zIndex = button.style.opacity = "";
        button.style.removeProperty("--artwork-light");
        button.style.removeProperty("--label-hit");
        button.style.removeProperty("--label-scale");
        button.style.setProperty("--labels", labels);
        const pressed = button.classList.contains("pressed");
        const displayScale = node.scale * symbols * (pressed ? 0.93 : 1);
        accent.outline(button, level.size * displayScale);
        place(button, x + dx, y + dy, displayScale);
    }
    if (scale > 0) ctx.restore();
}

function adornHub(level, x, y, size, labels, p, outgoing, visible = true) {
    const { hub, status, article } = level;
    hub.style.setProperty("--labels", p !== undefined && !outgoing ? Math.max(0, 1 - p * 4) : 0);
    if (status) {
        const morph = p !== undefined && !outgoing ? Math.max(0, Math.min(1, (p - 0.55) / 0.4)) : 1;
        const opacity = p !== undefined && outgoing ? Math.max(0, 1 - p / 0.28) : morph;
        const smooth = morph * morph * (3 - 2 * morph);
        hub.style.setProperty("--return", smooth);
        level.status.style.opacity = opacity;
        level.status.style.visibility = opacity && visible ? "visible" : "hidden";
        level.status.style.transform = `translate(${x}px,${y + size / 2}px) translateX(-50%)`;
    }
    if (article) {
        (level.detail?.layer ?? article).style.opacity = labels;
        if (level.detail) level.detail.backdrop.style.opacity = level.detail.shade * labels;
    }
}

function depthOrder(depth, camera) {
    return Math.max(1, Math.round(90000 - 40000 * depth / camera.framingDistance));
}

// The view volume contracts during approach. Peripheral objects still on the
// sightline fall outside it, including an old core directly behind the new one.
function rangeVisibility(pose, camera) {
    const end = 0.9 + 2.8 * (camera.distance / camera.framingDistance - 0.16);
    return Math.max(0, Math.min(1, (end - pose.range) / 0.35));
}

// Resolve temporary label intersections without moving anchors or hiding buttons.
function labelClear(level, node, size) {
    const { x, y, depth, diameter } = node.projection;
    const middle = y + diameter / 2 + 14;
    const half = (node.item.title.length * 3.9 + 5) * Math.max(1, diameter / level.size);
    const { projection: core } = level;
    const coreGapX = Math.max(0, Math.abs(x - core.x) - half);
    const coreGapY = Math.max(0, Math.abs(middle - core.y) - 9);
    if (Math.hypot(coreGapX, coreGapY) < size / 2 ||
        (coreGapX < 53 && middle >= core.y + size / 2 && middle < core.y + size / 2 + 42)) return false;
    return !level.nodes.some(peer => {
        const p = peer.projection;
        if (peer === node || !p.visible || p.depth >= depth) return false;
        const gap = Math.abs(p.x - x);
        const halfPeer = (peer.item.title.length * 3.9 + 5) * Math.max(1, p.diameter / level.size);
        return (gap < half + p.diameter / 2 && Math.abs(p.y - middle) < p.diameter / 2 + 10) ||
            (gap < half + halfPeer && Math.abs(p.y + p.diameter / 2 + 14 - middle) < 18);
    });
}

export function drawConstellation(ctx, level, settings, reduced, selected, accent, camera,
    travel = null, outgoing = false, boot = null) {
    const { hub, nodes, article, projection } = level;
    const { x, y, visible } = projection;
    const p = travel?.p;
    const origin = travel && !outgoing ? level.origin.world : null;
    const labels = travel ? (outgoing ? Math.max(0, 1 - p * 3) : travel.detail) : boot?.hudReveal ?? 1;
    const size = travel && !outgoing ? travel.diameter :
        level.detail?.diameter ?? level.core * 2 * (outgoing ? Math.min(3, projection.scale) : 1);
    hub.style.width = hub.style.height = size + "px";
    hub.style.visibility = visible ? "" : "hidden";
    hub.style.opacity = outgoing ? rangeVisibility(projection, camera) : "";
    hub.style.zIndex = level.detail ? "" : depthOrder(projection.depth, camera);
    hub.style.removeProperty("--artwork-light");
    if (level.status) level.status.style.zIndex = depthOrder(projection.depth, camera);
    accent.outline(hub, size);
    if (!travel && level.detail) drawHub(level);
    else place(hub, x, y, 1);
    adornHub(level, x, y, size, labels, p, outgoing, visible);
    if (boot) level.status.style.opacity = labels;
    if (article) return;

    for (const [index, node] of nodes.entries()) {
        const pose = node.projection;
        // Blend the presentation clamp into real perspective at either end.
        const blend = travel ? Math.min(1, (outgoing ? p : 1 - p) * 4) : 0;
        const rest = Math.max(44 / level.size, facingScale(pose.scale));
        const scale = boot ? 0.22 + 0.78 * boot.nodes[index].spread : 1;
        pose.diameter = scale * level.size * (rest + (Math.min(3, pose.scale) - rest) * blend);
    }
    ctx.save();
    for (const [index, node] of nodes.entries()) {
        const pose = node.projection;
        const ignition = boot?.nodes[index];
        const active = node === selected || (!selected && node === nodes[0]);
        const dx = pose.x - x, dy = pose.y - y;
        const radius = pose.diameter / 2;
        const showing = pose.visible && (!ignition || ignition.alpha > 0) &&
            (!origin || Math.hypot(dx, dy) > size * 0.32 + radius * 0.5);
        const cue = facingScale(pose.scale);
        const range = outgoing ? rangeVisibility(pose, camera) : 1;
        const visibility = Math.min(1, cue * 0.85) * (outgoing ? travel.links * range : 1);
        if (visible && showing && (!ignition || ignition.extent > 0)) {
            link(ctx, level, node, x, y, dx, dy, settings, reduced, active, visibility, radius, accent,
                camera, origin, size * 0.36, ignition, boot?.flow);
        }
        if (outgoing && node === selected) continue;
        const { button } = node;
        const scale = pose.diameter / level.size;
        const displayScale = button.classList.contains("pressed") ? Math.max(44 / level.size, scale * 0.93) : scale;
        button.classList.toggle("highlight", active);
        button.style.visibility = showing ? "" : "hidden";
        button.style.opacity = outgoing ? range : ignition?.alpha ?? "";
        button.style.zIndex = depthOrder(pose.depth, camera);
        button.style.setProperty("--artwork-light", Math.min(1, 0.68 + cue * 0.28) * (ignition?.icon ?? 1));
        if (ignition) {
            button.style.setProperty("--boot-outline", ignition.outline);
            button.style.setProperty("--boot-accent", ignition.tint * 100 + "%");
        }
        const clear = labelClear(level, node, size);
        button.style.setProperty("--label-hit", clear ? "auto" : "none");
        button.style.setProperty("--label-scale", 1 / Math.max(0.78, Math.min(1, displayScale)));
        button.style.setProperty("--labels", clear ? labels * Math.min(1, 0.9 + cue * 0.1) : 0);
        accent.outline(button, level.size * displayScale, cue);
        place(button, pose.x, pose.y, displayScale);
    }
    ctx.restore();
}
