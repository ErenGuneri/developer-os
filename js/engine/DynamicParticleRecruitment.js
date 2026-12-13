export const dynamicRecruitmentDefaults = Object.freeze({
    intervalSeconds: 0.045,
    movementThreshold: 7,
    minimumHomeDistance: 28,
    minimumImprovement: 12,
    searchRadius: 42,
    targetsPerPass: 64,
    replacementsPerPass: 10,
    maxConcurrentReplacements: 32,
    joinDistance: 14,
    fadeInSeconds: 0.075
});
export const recruitmentSettings = { ...dynamicRecruitmentDefaults };
export let recruitmentSettingsRevision = 0;
// Limits bound the existing per-pass search and handoff work, including live edits.
export const dynamicRecruitmentRanges = Object.freeze({
    intervalSeconds: [0.015, 0.25], movementThreshold: [0, 40], minimumHomeDistance: [0, 160],
    minimumImprovement: [0, 64], searchRadius: [4, 120], targetsPerPass: [1, 128],
    replacementsPerPass: [1, 32], maxConcurrentReplacements: [1, 64], joinDistance: [1, 64], fadeInSeconds: [0.01, 0.4]
});
export function configureDynamicRecruitment(patch) {
    for (const [key, value] of Object.entries(patch)) {
        const range = dynamicRecruitmentRanges[key];
        if (!Object.hasOwn(dynamicRecruitmentRanges, key) || !Number.isFinite(value) || value < range[0] || value > range[1] ||
            key.endsWith("PerPass") && !Number.isInteger(value) || key === "maxConcurrentReplacements" && !Number.isInteger(value)) {
            throw new RangeError(`Invalid Dynamic Recruitment setting: ${key}`);
        }
    }
    Object.assign(recruitmentSettings, patch);
    recruitmentSettingsRevision++;
    return { ...recruitmentSettings };
}

export function findNearbyParticle(engine, x, y, radius, maxDistanceSquared = radius * radius, reclaimingShape = null, maxReclaimDistanceSquared = 0) {
    const { columns, rows, offsetX, offsetY, spacing } = engine.grid;
    const left = Math.max(0, Math.ceil((x - radius - offsetX) / spacing));
    const right = Math.min(columns - 1, Math.floor((x + radius - offsetX) / spacing));
    const top = Math.max(0, Math.ceil((y - radius - offsetY) / spacing));
    const bottom = Math.min(rows - 1, Math.floor((y + radius - offsetY) / spacing));
    let nearest = null;
    let nearestDistance = maxDistanceSquared;

    for (let row = top; row <= bottom; row++) {
        for (let column = left; column <= right; column++) {
            const particle = engine.particles[row * columns + column];
            const dx = particle.homeX - x;
            const dy = particle.homeY - y;
            const distance = dx * dx + dy * dy;
            if (distance > nearestDistance || (distance === nearestDistance && nearest)) {
                continue;
            }
            const owner = engine.particleOwners.get(particle);
            if (owner) {
                if (owner !== reclaimingShape || !owner.returning.has(particle)) {
                    continue;
                }
                const travelX = particle.x - x;
                const travelY = particle.y - y;
                if (travelX * travelX + travelY * travelY > maxReclaimDistanceSquared) {
                    continue;
                }
            }
            nearest = particle;
            nearestDistance = distance;
        }
    }
    return nearest;
}

export function createRecruitment(targetCount, availabilityVersion) {
    return {
        incoming: new Map(),
        outgoing: new Map(),
        elapsed: recruitmentSettings.intervalSeconds,
        offsetX: 0,
        offsetY: 0,
        cursor: 0,
        remaining: targetCount,
        availabilityVersion,
        waitingForParticles: false
    };
}

export function cancelRecruitment(engine, shape, handoff) {
    const { incoming, outgoing } = shape.recruitment;
    incoming.delete(handoff.particle);
    outgoing.delete(handoff.previous);
    engine.returnShapeParticle(shape, handoff.particle, handoff.glow);
}

export function updateRecruitmentHandoffs(engine, shape, deltaTime, unwind = false) {
    const state = shape.recruitment;
    const settings = recruitmentSettings;
    for (const handoff of state.incoming.values()) {
        if (unwind) {
            handoff.glow = Math.max(0, handoff.glow - deltaTime / settings.fadeInSeconds);
            if (handoff.glow === 0) cancelRecruitment(engine, shape, handoff);
            continue;
        }
        const { particle, previous, index } = handoff;
        // The previous dot stays on the border until the newcomer can cover its slot.
        if (handoff.glow > 0 ||
            Math.hypot(particle.x - previous.x, particle.y - previous.y) <= settings.joinDistance ||
            Math.hypot(particle.x - particle.targetX, particle.y - particle.targetY) <= settings.joinDistance) {
            handoff.glow = Math.min(1, handoff.glow + deltaTime / settings.fadeInSeconds);
            if (handoff.glow === 1) {
                state.incoming.delete(particle);
                state.outgoing.delete(previous);
                shape.members[index] = particle;
                engine.returnShapeParticle(shape, previous);
            }
        }
    }
}

export function updateRecruitment(engine, shape, deltaTime) {
    const state = shape.recruitment;
    const settings = recruitmentSettings;
    updateRecruitmentHandoffs(engine, shape, deltaTime);
    state.elapsed = Math.min(settings.intervalSeconds, state.elapsed + deltaTime);
    if (state.elapsed < settings.intervalSeconds) {
        return;
    }
    if (!shape.settledRecruitment && Math.hypot(state.offsetX, state.offsetY) >= settings.movementThreshold) {
        state.offsetX = 0;
        state.offsetY = 0;
        state.remaining = shape.members.length;
        state.waitingForParticles = false;

        // A quick reversal can make an unlit replacement less suitable than the original.
        for (const handoff of state.incoming.values()) {
            if (handoff.glow === 0) {
                const { particle, previous } = handoff;
                const x = previous.targetX;
                const y = previous.targetY;
                const replacementDistance = Math.hypot(particle.homeX - x, particle.homeY - y);
                const previousDistance = Math.hypot(previous.homeX - x, previous.homeY - y);
                if (replacementDistance + settings.minimumImprovement > previousDistance) {
                    cancelRecruitment(engine, shape, handoff);
                }
            }
        }
    }
    if (!shape.settledRecruitment && state.remaining === 0 && state.waitingForParticles && state.availabilityVersion !== engine.particleAvailabilityVersion) {
        state.remaining = shape.members.length;
        state.waitingForParticles = false;
    }

    return scanRecruitment(engine, shape);
}

export function startRecruitmentHandoff(shape, handoff) {
    const { particle, previous } = handoff;
    shape.recruitment.incoming.set(particle, handoff);
    shape.recruitment.outgoing.set(previous, handoff);
    particle.setTarget(previous.targetX, previous.targetY);
}

export function scanRecruitment(engine, shape, traversal = null, prepared = null) {
    const state = shape.recruitment;
    const settings = recruitmentSettings;
    const budget = Math.min(settings.replacementsPerPass,
        settings.maxConcurrentReplacements - state.incoming.size - (prepared?.size ?? 0));
    if (state.remaining === 0 || budget <= 0 || engine.particleOwners.size === engine.particles.length) {
        return;
    }
    state.elapsed = 0;
    state.availabilityVersion = engine.particleAvailabilityVersion;
    let replaced = 0;
    for (let checked = 0; checked < settings.targetsPerPass && state.remaining > 0 && replaced < budget; checked++) {
        const index = traversal ? traversal.next().value : state.cursor % shape.members.length;
        state.cursor = (state.cursor + 1) % shape.members.length;
        state.remaining--;
        const current = shape.members[index];
        if (state.outgoing.has(current)) {
            continue;
        }

        const x = current.targetX;
        const y = current.targetY;
        const distance = Math.hypot(current.homeX - x, current.homeY - y);
        const radius = Math.min(settings.searchRadius, distance - settings.minimumImprovement);
        if (distance < settings.minimumHomeDistance || radius <= 0) {
            continue;
        }

        const particle = findNearbyParticle(engine, x, y, radius);
        if (particle) {
            // A zero improvement slider must not keep Settled swapping equal-distance dots.
            if (shape.settledRecruitment && distance - Math.hypot(particle.homeX - x, particle.homeY - y) <= 1e-6) continue;
            const handoff = { index, previous: current, particle, glow: 0 };
            engine.particleOwners.set(particle, shape);
            if (prepared) prepared.set(particle, handoff);
            else startRecruitmentHandoff(shape, handoff);
            replaced++;
            if (prepared && engine.particleOwners.size === engine.particles.length) break;
        } else {
            state.waitingForParticles = true;
        }
    }
    return replaced;
}
