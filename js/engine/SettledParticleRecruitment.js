import { recruitmentSettingsRevision, updateRecruitment, updateRecruitmentHandoffs } from "./DynamicParticleRecruitment.js";

export const settledRecruitmentDefaults = Object.freeze({ settleDelay: 0.15 });
export const settledRecruitmentSettings = { ...settledRecruitmentDefaults };
export function configureSettledRecruitment({ settleDelay }) {
    if (!Number.isFinite(settleDelay) || settleDelay < 0 || settleDelay > 1) throw new RangeError("Invalid settle delay");
    settledRecruitmentSettings.settleDelay = settleDelay;
}
export function createSettledRecruitment() {
    return { interacting: false, idle: 0, dirty: true, improved: false, converged: false,
        unwinding: false, revision: recruitmentSettingsRevision };
}
export function invalidateSettledRecruitment(shape) {
    if (!shape?.settledRecruitment) return;
    const settled = shape.settledRecruitment;
    settled.idle = 0; settled.dirty = true; settled.converged = false;
}
export function setSettledInteraction(shape, interacting) {
    if (!shape?.settledRecruitment) return;
    shape.settledRecruitment.interacting = interacting;
    if (interacting) shape.settledRecruitment.unwinding = true;
    invalidateSettledRecruitment(shape);
}
export function updateSettledRecruitment(engine, shape, dt) {
    const settled = shape.settledRecruitment, state = shape.recruitment;
    if (settled.revision !== recruitmentSettingsRevision) {
        settled.revision = recruitmentSettingsRevision;
        invalidateSettledRecruitment(shape);
    }
    // Never swap border members during inspection. Fade newcomers away while originals stay.
    if (settled.unwinding) {
        updateRecruitmentHandoffs(engine, shape, dt, true);
        settled.unwinding = state.incoming.size > 0;
    }
    if (settled.interacting) return;
    settled.idle += dt;
    if (settled.unwinding || settled.idle + 1e-9 < settledRecruitmentSettings.settleDelay) return;
    if (settled.dirty) {
        state.remaining = shape.members.length; state.cursor = 0;
        state.offsetX = 0; state.offsetY = 0; state.waitingForParticles = false;
        settled.dirty = false; settled.improved = false;
    }
    if (settled.converged) {
        if (!state.waitingForParticles || state.availabilityVersion === engine.particleAvailabilityVersion) return;
        state.remaining = shape.members.length; state.waitingForParticles = false;
        settled.converged = false;
    }
    // Park a starved pass until availability changes; no repeated spatial scans.
    if (!state.incoming.size && engine.particleOwners.size === engine.particles.length) {
        state.waitingForParticles = true; state.availabilityVersion = engine.particleAvailabilityVersion;
        settled.converged = true; return;
    }
    // Settled passes are driven by completion, never by Dynamic's accumulated movement trigger.
    state.offsetX = 0; state.offsetY = 0;
    settled.improved = (updateRecruitment(engine, shape, dt) > 0) || settled.improved;
    if (state.remaining === 0 && state.incoming.size === 0) {
        if (settled.improved) {
            state.remaining = shape.members.length; state.waitingForParticles = false;
            settled.improved = false;
        } else settled.converged = true;
    }
}
