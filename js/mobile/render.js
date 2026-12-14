const tau = Math.PI * 2;
const dash = [1.5, 5];
const solid = [];

function circle(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, tau);
    ctx.fill();
}

// Fixed latitude samples on a breathing, rippled sphere. Cache the unit
// directions so the animated projection only needs a few trig calls per row.
const rows = [];
for (let i = 1; i < 32; i++) {
    const latitude = i * Math.PI / 32;
    const radius = Math.sin(latitude);
    const count = Math.round(72 * radius);
    const samples = [];
    for (let j = 0; j < count; j++) {
        const a = tau * j / count;
        samples.push([Math.cos(a), Math.sin(a), Math.sin(a * 3), Math.cos(a * 3)]);
    }
    rows.push({ latitude, radius, height: Math.cos(latitude), samples });
}

function core(ctx, level, alpha, time) {
    const r = level.core;
    ctx.translate(level.cx, level.cy);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#050505";
    circle(ctx, 0, 0, r * 1.04);
    ctx.fillStyle = "#fff";
    const pulse = 0.93 + 0.07 * Math.sin(time * 1.7);
    const tilt = 0.37 + 0.15 * Math.sin(time * 0.6);
    const c = Math.cos(tilt), s = Math.sin(tilt);
    ctx.rotate(-0.48);
    for (const row of rows) {
        const phase = row.latitude * 5 + time * 0.95;
        const u = Math.cos(phase), v = Math.sin(phase);
        const twist = 0.18 * Math.sin(phase * 0.67);
        const a = Math.cos(twist), b = Math.sin(twist);
        for (let i = 0; i < row.samples.length; i++) {
            const pt = row.samples[i];
            const ripple = (pt[2] * u + pt[3] * v) * 0.09 * row.radius;
            const width = row.radius * (0.93 + ripple);
            const x = (pt[0] * a - pt[1] * b) * width;
            const z = (pt[1] * a + pt[0] * b) * width;
            const y = row.height * 0.95 + ripple;
            const depth = z * c + y * s;
            ctx.globalAlpha = alpha * pulse * (depth > 0 ? 0.72 + depth * 0.28 : 0.21);
            const size = Math.max(0.45, r / 52) * (depth > 0 ? 1.85 : 1.25);
            ctx.fillRect(x * r - size / 2, (y * c - z * s) * r - size / 2, size, size);
        }
    }
}

function connections(ctx, level, alpha, settings, time, selected, reduced) {
    const { cx, cy, rx, ry } = level;
    ctx.strokeStyle = ctx.fillStyle = "#fff";
    ctx.globalAlpha = alpha * 0.32;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, tau);
    ctx.stroke();
    ctx.setLineDash(solid);
    // Registration marks on the orbit, stationary while the nodes rotate.
    for (let i = 0; i < 12; i++) {
        const a = tau * i / 12;
        const x = cx + rx * Math.cos(a), y = cy + ry * Math.sin(a);
        ctx.fillRect(x - 3, y - 0.5, 6, 1);
        ctx.fillRect(x - 0.5, y - 3, 1, 6);
    }
    for (const node of level.nodes) {
        const dx = node.x - cx, dy = node.y - cy;
        const length = Math.hypot(dx, dy);
        const active = node === selected;
        const pulse = 0.88 + 0.12 * Math.sin(time * 1.8 + node.phase);
        ctx.globalAlpha = alpha * (active ? 1 : settings.opacity * pulse);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(node.x, node.y);
        ctx.stroke();
        if (reduced || !settings.frequency || !settings.brightness) continue;
        const gap = settings.packetSpeed / settings.frequency;
        const offset = (level.signal + node.phase) % 1;
        for (let d = offset * gap; d < length - level.size * node.scale / 2; d += gap) {
            if (d < level.core) continue;
            const x = cx + dx * d / length, y = cy + dy * d / length;
            ctx.globalAlpha = alpha * settings.brightness * 0.22;
            circle(ctx, x, y, 4);
            ctx.globalAlpha = alpha * settings.brightness;
            circle(ctx, x, y, 1.85);
        }
    }
}

export function drawLevel(ctx, level, settings, reduced, selected, alpha = 1, scale = 1, x = 0, y = 0) {
    const element = level.element;
    const time = reduced ? 0 : level.time;
    if (scale !== 1 || x || y || element.style.transform) {
        element.style.transform = scale === 1 && !x && !y ? "" : `matrix(${scale},0,0,${scale},${x},${y})`;
        element.style.setProperty("--labels", alpha * alpha / (scale * scale));
    }
    if (alpha !== 1 || element.style.opacity !== "1") element.style.opacity = alpha;
    ctx.save();
    ctx.transform(scale, 0, 0, scale, x, y);
    if (level.nodes.length) connections(ctx, level, alpha, settings, time, selected, reduced);
    core(ctx, level, alpha, time);
    ctx.restore();
    for (const node of level.nodes) {
        const size = node.scale * (node.button.classList.contains("pressed") ? 0.93 : 1);
        node.button.style.transform = `translate(${node.x}px,${node.y}px) translate(-50%,-50%) scale(${size})`;
    }
}
