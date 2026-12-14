const tau = Math.PI * 2;
const dash = [1.5, 5];
const solid = [];

function circle(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, tau);
    ctx.fill();
}

function place(button, x, y, scale) {
    button.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${scale})`;
}

function link(ctx, level, node, x, y, dx, dy, settings, reduced, active, visibility, radius) {
    const length = Math.hypot(dx, dy);
    const pulse = 0.88 + 0.12 * Math.sin(level.time * 1.8 + node.phase);
    ctx.globalAlpha = visibility * settings.opacity * pulse;
    ctx.strokeStyle = "#eee";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
    if (active) {
        ctx.strokeStyle = settings.accent;
        ctx.globalAlpha = visibility * settings.intensity;
        ctx.stroke();
    }
    if (reduced || !settings.frequency || !settings.brightness) return;
    const gap = settings.packetSpeed / settings.frequency;
    const offset = (level.signal + node.phase) % 1;
    const brightness = visibility * settings.brightness;
    for (let d = offset * gap; d < length - radius; d += gap) {
        if (d < level.core * 0.65) continue;
        const px = x + dx * d / length, py = y + dy * d / length;
        ctx.fillStyle = settings.accent;
        ctx.globalAlpha = brightness * settings.intensity * settings.packetGlowIntensity;
        circle(ctx, px, py, settings.packetGlowRadius);
        ctx.globalAlpha = brightness * settings.intensity;
        circle(ctx, px, py, settings.packetRadius);
        ctx.fillStyle = "#fff";
        ctx.globalAlpha = brightness;
        circle(ctx, px, py, settings.packetCoreRadius);
    }
}

// The SVG and the cloud share a center and scale even during a docked return.
export function drawHub(level) {
    place(level.hub, level.cx, level.cy, level.detail?.scale ?? 1);
}

// Local -> screen projection is shared by the DOM, hit regions and Canvas.
// A promoted button is only placed once, as the hub of the incoming branch.
export function drawLevel(ctx, level, settings, reduced, selected, camera = null, outgoing = false) {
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
    hub.style.setProperty("--labels", camera && !outgoing ? Math.max(0, 1 - camera.p * 4) : 0);
    if (level.status) {
        const morph = camera && !outgoing ? Math.max(0, Math.min(1, (camera.p - 0.55) / 0.4)) : 1;
        const opacity = camera && outgoing ? Math.max(0, 1 - camera.p / 0.28) : morph;
        const smooth = morph * morph * (3 - 2 * morph);
        hub.style.setProperty("--return", smooth);
        level.status.style.opacity = opacity;
        level.status.style.visibility = opacity ? "visible" : "hidden";
        level.status.style.transform = `translate(${x}px,${y + size / 2}px) translateX(-50%)`;
    }
    if (article) {
        (level.detail?.layer ?? article).style.opacity = labels;
        if (level.detail) level.detail.backdrop.style.opacity = level.detail.shade * labels;
        return;
    }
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
            link(ctx, level, node, x, y, dx, dy, settings, reduced, active, links, level.size * symbols / 2);
        }
        if (outgoing && node === selected) continue;
        button.classList.toggle("highlight", active);
        button.style.setProperty("--labels", labels);
        const pressed = button.classList.contains("pressed");
        place(button, x + dx, y + dy, node.scale * symbols * (pressed ? 0.93 : 1));
    }
    if (scale > 0) ctx.restore();
}
