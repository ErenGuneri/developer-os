import { findNearbyParticle } from "./DynamicParticleRecruitment.js";

export const realTimeRecruitmentSettings = {
    searchRadius: 42,
    minimumImprovementSquared: 32,
    maxReclaimDistance: 56,
    targetsPerFrame: 256,
    replacementsPerFrame: 48,
    incomingSpring: { stiffness: 1100, damping: 62 },
    outgoingSpring: { stiffness: 600, damping: 45 },
    initialGlow: 0.7,
    fadeInSeconds: 0.045,
    fadeOutSeconds: 0.06
};

export function createRealTimeRecruitment(targetCount, availabilityVersion) {
    return { cursor: 0, remaining: targetCount, availabilityVersion, waitingForParticles: false };
}

export function updateRealTimeRecruitment(engine, shape) {
    const state = shape.realTimeRecruitment;
    if (state.remaining === 0 && state.waitingForParticles && state.availabilityVersion !== engine.particleAvailabilityVersion) {
        state.remaining = shape.members.length;
        state.waitingForParticles = false;
    }
    if (state.remaining === 0) {
        return;
    }

    const settings = realTimeRecruitmentSettings;
    const searchDistanceSquared = settings.searchRadius * settings.searchRadius;
    const reclaimDistanceSquared = settings.maxReclaimDistance * settings.maxReclaimDistance;
    state.availabilityVersion = engine.particleAvailabilityVersion;
    let replaced = 0;
    for (let checked = 0; checked < settings.targetsPerFrame && state.remaining > 0 && replaced < settings.replacementsPerFrame; checked++) {
        const index = state.cursor % shape.members.length;
        state.cursor = (index + 1) % shape.members.length;
        state.remaining--;
        const current = shape.members[index];
        const x = current.targetX;
        const y = current.targetY;
        const dx = current.homeX - x;
        const dy = current.homeY - y;
        const maxDistanceSquared = Math.min(searchDistanceSquared, dx * dx + dy * dy - settings.minimumImprovementSquared);
        if (maxDistanceSquared < 0) {
            continue;
        }

        const next = findNearbyParticle(engine, x, y, settings.searchRadius, maxDistanceSquared, shape, reclaimDistanceSquared);
        if (!next) {
            state.waitingForParticles = true;
            continue;
        }

        // Geometry and ownership switch now. Physics and glow catch up independently.
        const glow = Math.max(settings.initialGlow, shape.returning.get(next) ?? 0);
        shape.returning.delete(next);
        engine.particleOwners.set(next, shape);
        shape.members[index] = next;
        next.handoffGlow = glow < 1 ? glow : null;
        next.handoffSpring = settings.incomingSpring;
        next.setTarget(x, y);
        engine.returnShapeParticle(shape, current, current.handoffGlow ?? 1);
        current.handoffSpring = settings.outgoingSpring;
        replaced++;
    }
}
