import {
    dynamicRecruitmentDefaults, scanRecruitment, startRecruitmentHandoff,
    updateRecruitmentHandoffs, validateRecruitmentSettings
} from "./DynamicParticleRecruitment.js";

export const settledRecruitmentDefaults = Object.freeze({
    ...dynamicRecruitmentDefaults,
    settleDelay: 0,
    pattern: "sequential",
    intervalSeconds: 0.015,
    targetsPerPass: 128,
    replacementsPerPass: 32,
    maxConcurrentReplacements: 64,
    fadeInSeconds: 0.05
});
export const settledRecruitmentSettings = { ...settledRecruitmentDefaults };
let settingsRevision = 0;
export function configureSettledRecruitment({
    settleDelay = settledRecruitmentSettings.settleDelay, pattern = settledRecruitmentSettings.pattern,
    ...scanSettings
}) {
    if (!Number.isFinite(settleDelay) || settleDelay < 0 || settleDelay > 1) throw new RangeError("Invalid settle delay");
    if (!["sequential", "distributed", "simultaneous"].includes(pattern)) throw new RangeError("Invalid recruitment pattern");
    validateRecruitmentSettings(scanSettings);
    const patch = { ...scanSettings, settleDelay, pattern };
    if (Object.entries(patch).every(([key, value]) => settledRecruitmentSettings[key] === value)) return;
    Object.assign(settledRecruitmentSettings, patch);
    settingsRevision++;
}

export function createSettledRecruitment() {
    return {
        interacting: false, idle: 0, dirty: true, improved: false, converged: false, unwinding: false,
        settingsRevision, prepared: new Map(), traversal: null
    };
}

export function invalidateSettledRecruitment(engine, shape) {
    const settled = shape?.settledRecruitment;
    if (!settled) return;
    for (const particle of settled.prepared.keys()) {
        engine.particleOwners.delete(particle);
        engine.particleAvailabilityVersion++;
    }
    settled.prepared.clear();
    settled.idle = 0;
    settled.dirty = true;
    settled.converged = false;
}

export function setSettledInteraction(engine, shape, interacting) {
    if (!shape?.settledRecruitment) return;
    shape.settledRecruitment.interacting = interacting;
    if (interacting) shape.settledRecruitment.unwinding = true;
    invalidateSettledRecruitment(engine, shape);
}

// Bit-reversed indices visit opposite halves, then quarters, then finer subdivisions.
// Skip the indices beyond the perimeter so arbitrary lengths still visit each slot once.
function* distributedSlots(count) {
    const bits = Math.ceil(Math.log2(count));
    for (let cursor = 0; cursor < 2 ** bits; cursor++) {
        let index = 0;
        for (let bit = 0; bit < bits; bit++) index = (index << 1) | ((cursor >>> bit) & 1);
        if (index < count) yield index;
    }
}

function beginPass(engine, shape) {
    const settled = shape.settledRecruitment;
    const state = shape.recruitment;
    state.remaining = shape.members.length;
    state.cursor = 0;
    state.waitingForParticles = false;
    settled.availabilityVersion = engine.particleAvailabilityVersion;
    settled.traversal = settledRecruitmentSettings.pattern === "sequential" ? null : distributedSlots(state.remaining);
    settled.improved = state.incoming.size > 0;
    settled.converged = false;
}

export function updateSettledRecruitment(engine, shape, dt) {
    const settled = shape.settledRecruitment;
    const state = shape.recruitment;
    const settings = settledRecruitmentSettings;
    if (settled.settingsRevision !== settingsRevision) {
        settled.settingsRevision = settingsRevision;
        invalidateSettledRecruitment(engine, shape);
    }
    // Never swap border members during inspection. Fade newcomers away while originals stay.
    if (settled.unwinding) {
        updateRecruitmentHandoffs(engine, shape, dt, settings, true);
        settled.unwinding = state.incoming.size > 0;
    }
    if (settled.interacting) return;
    settled.idle += dt;
    if (settled.unwinding || settled.idle + 1e-9 < settings.settleDelay) return;
    if (settled.dirty) {
        beginPass(engine, shape);
        state.elapsed = settings.intervalSeconds;
        settled.dirty = false;
    }
    if (settled.converged) {
        if (!state.waitingForParticles || settled.availabilityVersion === engine.particleAvailabilityVersion) return;
        beginPass(engine, shape);
    }
    if (state.incoming.size) updateRecruitmentHandoffs(engine, shape, dt, settings);
    state.elapsed = Math.min(settings.intervalSeconds, state.elapsed + dt);
    // Settled owns its stationary pass triggers. Leave no stale movement offset on mode switches.
    state.offsetX = 0;
    state.offsetY = 0;
    const prepared = settings.pattern === "simultaneous" ? settled.prepared : null;
    // Finish the previous flight before preparing another synchronized batch.
    if (state.elapsed >= settings.intervalSeconds && (!prepared || state.incoming.size === 0)) {
        const found = scanRecruitment(engine, shape, settings, settled.traversal, prepared);
        if (found && !prepared) settled.improved = true;
    }

    const full = engine.particleOwners.size === engine.particles.length;
    if (prepared?.size && (state.remaining === 0 || full ||
        prepared.size + state.incoming.size >= settings.maxConcurrentReplacements)) {
        for (const handoff of prepared.values()) startRecruitmentHandoff(shape, handoff);
        prepared.clear();
        settled.improved = true;
    }
    if (state.incoming.size) return;
    if (full) {
        // Park until some particle is released, including when another window holds a batch.
        state.waitingForParticles = true;
        settled.availabilityVersion = engine.particleAvailabilityVersion;
        settled.converged = true;
    } else if (state.remaining === 0) {
        if (settled.improved) beginPass(engine, shape);
        else settled.converged = true;
    }
}
