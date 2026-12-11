export function sampleConnection(route, count, progress = 1, targets = []) {
    targets.length = count;
    for (let i = 1; i <= count; i++) {
        let distance = route.length * progress * i / (count + 1);
        for (let j = 1; j < route.points.length; j++) {
            const p = route.points[j], previous = route.points[j - 1];
            if (distance <= p.distance || j === route.points.length - 1) {
                const t = p.distance ? Math.min(1, distance / p.distance) : 0;
                const target = targets[i - 1] ??= {};
                target.x = previous.x + (p.x - previous.x) * t;
                target.y = previous.y + (p.y - previous.y) * t;
                break;
            }
            distance -= p.distance;
        }
    }
    return targets;
}

export function yieldConnectionParticles(lines) {
    for (const entry of lines.entries) {
        const shape = lines.engine.shapes.get(entry.id);
        if (!shape) continue;
        lines.engine.releaseShape(entry.id);
        // Functional windows may reclaim these dots without resetting motion.
        for (const particle of shape.returning.keys()) lines.engine.particleOwners.delete(particle);
        lines.engine.shapes.delete(entry.id);
        entry.particleKey = null;
    }
    lines.engine.particleAvailabilityVersion++;
}

export function updateConnectionParticles(lines, entry) {
    const { engine, settings } = lines;
    const layer = lines.manager.shapeLayers?.get(entry.id);
    if (layer) layer.color = `rgb(${entry.brightness}, ${entry.brightness}, ${entry.brightness})`;
    if (settings.renderMode === "solid" || !entry.windowEntry.preview.isOpen) {
        engine.releaseShape(entry.id);
        entry.particlesActive = false;
        entry.particleKey = null;
        return;
    }
    const shape = engine.shapes.get(entry.id);
    const length = entry.route.length * entry.progress;
    const spacing = entry.spacing ?? settings.particleSpacing;
    let count = shape?.active ? shape.members.length : 0;
    if (!count || Math.abs(length - (count + 1) * spacing) > settings.lengthHysteresis) count = Math.max(0, Math.floor(length / spacing) - 1);
    const key = `${entry.x},${entry.y},${entry.sx},${entry.sy},${entry.progress},${count},${settings.style}`;
    if (entry.particleKey === key && shape?.active) { entry.particlesActive = true; return; }
    let used = 0;
    used += shape?.returning.size ?? 0;
    for (const other of lines.entries) {
        const group = engine.shapes.get(other.id);
        if (group && other !== entry) used += (group.active ? group.members.length : 0) + group.returning.size;
    }
    const budget = Math.max(0, Math.min(Math.floor(engine.particles.length * settings.decorativeFraction) - used,
        engine.getAvailableParticleCount(entry.id) - settings.windowReserve));
    if (count > budget) {
        count = budget;
        entry.spacing = count ? length / (count + 1) : settings.particleSpacing;
    } else entry.spacing = spacing;
    if (!count || entry.spacing > settings.maxParticleSpacing || !length) {
        engine.releaseShape(entry.id); entry.particlesActive = false; return;
    }
    const targets = sampleConnection(entry.route, count, entry.progress);
    if (shape?.active && shape.members.length === count) {
        shape.members.forEach((p, i) => p.setTarget(targets[i].x, targets[i].y));
        entry.particlesActive = true;
    } else {
        const candidates = new Set(shape ? [...shape.members, ...shape.returning.keys()] : []);
        const grid = engine.grid;
        for (const target of targets) {
            const column = Math.round((target.x - grid.offsetX) / grid.spacing);
            const row = Math.round((target.y - grid.offsetY) / grid.spacing);
            for (let y = Math.max(0, row - 3); y <= Math.min(grid.rows - 1, row + 3); y++) {
                for (let x = Math.max(0, column - 3); x <= Math.min(grid.columns - 1, column + 3); x++) candidates.add(engine.particles[y * grid.columns + x]);
            }
        }
        entry.particlesActive = engine.formShape(entry.id, targets, { dissolve: true, candidates: [...candidates] });
        if (!entry.particlesActive) engine.releaseShape(entry.id);
    }
    entry.particleKey = key;
    lines.paintDirty = true;
}
