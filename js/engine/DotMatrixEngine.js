import { Particle, ParticleState } from "./Particle.js";
import { ParticleVisuals } from "./ParticleVisuals.js";
import { RadialWave } from "./RadialWave.js";
import { cancelRecruitment, createRecruitment, updateRecruitment } from "./DynamicParticleRecruitment.js";
import { createRealTimeRecruitment, realTimeRecruitmentSettings, updateRealTimeRecruitment } from "./RealTimeParticleRecruitment.js";
import { createSettledRecruitment, invalidateSettledRecruitment, setSettledInteraction, updateSettledRecruitment } from "./SettledParticleRecruitment.js";

export class DotMatrixEngine {

    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext("2d");

        // Grid settings
        this.spacing = 20;
        this.dotRadius = 1.2;
        this.dotColor = "#484848";

        // Canvas dimensions
        this.width = 0;
        this.height = 0;

        // Particle collection
        this.particles = [];
        this.visuals = new ParticleVisuals(this);
        this.shapes = new Map();
        this.particleOwners = new Map();
        this.waves = new RadialWave(this);
        this.particleAvailabilityVersion = 0;
        this.shapeColor = "#e8e8e8";
        this.shapeReturnFadeSeconds = 0.26;

        // Pointer data
        this.pointer = {
            x: 0,
            y: 0,
            active: false
        };

        // Interaction settings
        this.interactionRadius = 80;
        this.interactionStrength = 25;
        this.interactionMode = "repulsion";

        // Spring settings
        this.springStiffness = 300;
        this.springDamping = 25;

        // Reactive spring settings
        this.reactiveStiffness = 300;
        this.reactiveDamping = 25;
        
    }

    update(deltaTime) {
        this.visuals.update(deltaTime);
        this.waves.update(deltaTime);

        for (const shape of this.shapes.values()) {
            if (shape.realTimeRecruitment && !shape.recruitmentPaused) {
                updateRealTimeRecruitment(this, shape);
            }
        }

        for (const particle of this.particles) {
            if (particle.visual && this.particleOwners.has(particle)) this.visuals.protect(particle);

            this.updatePointerInteraction(particle);

            const isReactive =
                particle.state === ParticleState.REACTIVE;
            const handoffSpring = particle.handoffSpring;

            const stiffness = handoffSpring?.stiffness ?? (isReactive
                ? this.reactiveStiffness
                : this.springStiffness);

            const damping = handoffSpring?.damping ?? (isReactive
                ? this.reactiveDamping
                : this.springDamping);

            particle.update(
                deltaTime,
                stiffness,
                damping
            );

            if (handoffSpring === realTimeRecruitmentSettings.incomingSpring && particle.state === ParticleState.IDLE) {
                particle.handoffSpring = null;
            }
            if (particle.handoffGlow !== null) {
                const { initialGlow, fadeInSeconds } = realTimeRecruitmentSettings;
                const glow = particle.handoffGlow + deltaTime * (1 - initialGlow) / fadeInSeconds;
                particle.handoffGlow = glow >= 1 ? null : glow;
            }
        }

        for (const shape of this.shapes.values()) {
            for (const particle of shape.returning.keys()) {
                const fastReturn = particle.handoffSpring === realTimeRecruitmentSettings.outgoingSpring;
                const brightness = shape.returning.get(particle);
                if (particle.state === ParticleState.IDLE && (!fastReturn || brightness <= 0)) {
                    particle.handoffSpring = null;
                    shape.returning.delete(particle);
                    this.particleOwners.delete(particle);
                    this.particleAvailabilityVersion++;
                } else if (brightness > 0) {
                    const fadeSeconds = fastReturn ? realTimeRecruitmentSettings.fadeOutSeconds : this.shapeReturnFadeSeconds;
                    shape.returning.set(particle, Math.max(0, brightness - deltaTime / fadeSeconds));
                }
            }
            if (!shape.active && shape.returning.size === 0) {
                this.shapes.delete(shape.id);
            }
            if (shape.recruitment && !shape.recruitmentPaused) {
                if (shape.settledRecruitment) updateSettledRecruitment(this, shape, deltaTime);
                else updateRecruitment(this, shape, deltaTime);
            }
        }
    }

    updatePointerInteraction(particle) {

        // Protect particles with assigned targets
        const targetsHome =
            particle.targetX === particle.homeX &&
            particle.targetY === particle.homeY;

        if (
            this.particleOwners.has(particle) ||
            particle.state === ParticleState.SEEK
        ) {
            return;
        }

        if (
            particle.state !== ParticleState.REACTIVE &&
            !targetsHome
        ) {
            return;
        }

        // Pointer is outside the canvas
        if (!this.pointer.active) {

            if (particle.state === ParticleState.REACTIVE) {
                particle.returnHome();
            }

            return;
        }

        // Direction from pointer to particle's home
        const dx = particle.homeX - this.pointer.x;
        const dy = particle.homeY - this.pointer.y;

        const distance = Math.hypot(dx, dy);

        // Outside interaction radius
        if (distance >= this.interactionRadius) {

            if (particle.state === ParticleState.REACTIVE) {
                particle.returnHome();
            }

            return;
        }

        // Calculate distance-based influence
        const influence =
            1 - distance / this.interactionRadius;

        // Normalize direction
        const directionX = distance > 0 ? dx / distance : 1;
        const directionY = distance > 0 ? dy / distance : 0;

        let displacement =
            influence * this.interactionStrength;

        // Reverse direction for attraction
        if (this.interactionMode === "attraction") {

            displacement = -Math.min(displacement, distance);
        }

        // Calculate target position
        const targetX =
            particle.homeX + directionX * displacement;

        const targetY =
            particle.homeY + directionY * displacement;

        particle.setReactiveTarget(targetX, targetY);
    }

    resize() {
        const dpr = window.devicePixelRatio || 1;
        this.pixelRatio = dpr;

        this.width = this.canvas.clientWidth;
        this.height = this.canvas.clientHeight;

        this.canvas.width = Math.round(this.width * dpr);
        this.canvas.height = Math.round(this.height * dpr);

        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        this.generateGrid();
    }

    render(shapeLayers) {
        // Clear in viewport CSS pixels before applying the world transform.
        const dpr = this.pixelRatio || 1;
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.ctx.clearRect(
            0,
            0,
            this.width,
            this.height
        );

        if (shapeLayers) {
            for (const layer of shapeLayers.values()) {
                layer.context?.setTransform(dpr, 0, 0, dpr, 0, 0);
                layer.context?.clearRect(0, 0, this.width, this.height);
                if (layer.context && this.camera) this.camera.applyToContext(layer.context, dpr);
            }
        }
        this.camera?.applyToContext(this.ctx, dpr);
        this.drawParticles(shapeLayers);
    }

    generateGrid() {
        this.waves.invalidate();
        this.visuals.clear();

        this.shapes.clear();
        this.particleOwners.clear();
        this.particleAvailabilityVersion = 0;
        this.particles = [];

        const columns = Math.floor(
            this.width / this.spacing
        );

        const rows = Math.floor(
            this.height / this.spacing
        );

        const offsetX =
            (this.width - (columns - 1) * this.spacing) / 2;

        const offsetY =
            (this.height - (rows - 1) * this.spacing) / 2;

        // Home coordinates map directly to the row-major particle pool.
        this.grid = { columns, rows, offsetX, offsetY, spacing: this.spacing };

        for (let row = 0; row < rows; row++) {

            for (let col = 0; col < columns; col++) {

                const x = offsetX + col * this.spacing;
                const y = offsetY + row * this.spacing;

                const particle = new Particle(
                    x,
                    y,
                    this.dotRadius,
                    this.dotColor
                );

                this.particles.push(particle);
            }
        }
    }

    getAvailableParticleCount(id) {
        const shape = this.shapes.get(id);
        const assigned = shape?.active ? shape.members.length : 0;
        return this.particles.length - this.particleOwners.size + assigned + (shape?.returning.size ?? 0)
            + (shape?.settledRecruitment?.prepared.size ?? 0);
    }

    getShapeParticles(id) {
        const shape = this.shapes.get(id);
        return shape?.active ? shape.members.slice() : [];
    }

    formShape(id, targets, { dissolve = false, candidates = null } = {}) {
        if (candidates && targets.length > candidates.filter(p => !this.particleOwners.has(p) || this.particleOwners.get(p)?.id === id).length) return false;
        if (
            id === undefined ||
            id === null ||
            !Array.isArray(targets) ||
            targets.length === 0 ||
            targets.length > this.getAvailableParticleCount(id)
        ) {
            return false;
        }
        const slots = targets[0]?.slot === undefined ? null : new Map();
        for (let i = 0; i < targets.length; i++) {
            const target = targets[i];
            if (!Number.isFinite(target?.x) || !Number.isFinite(target?.y)) {
                return false;
            }
            if (slots) {
                if (target.slot === undefined || slots.has(target.slot)) {
                    return false;
                }
                slots.set(target.slot, i);
            } else if (target.slot !== undefined) {
                return false;
            }
        }

        let shape = this.shapes.get(id);
        if (!shape) {
            shape = {
                id, active: false, members: [], slots: null, returning: new Map(),
                dissolve, recruitment: null, realTimeRecruitment: null
            };
            this.shapes.set(id, shape);
        }
        invalidateSettledRecruitment(this, shape);

        const members = new Array(targets.length);
        const retained = new Set();
        // Reserve previous slots first, including dots that can still reverse their return.
        for (let i = 0; i < targets.length; i++) {
            let previousIndex;
            if (slots) {
                previousIndex = shape.slots?.get(targets[i].slot);
            } else if (!shape.slots) {
                previousIndex = i;
            }
            const particle = shape.members[previousIndex];
            if (particle && this.particleOwners.get(particle) === shape) {
                members[i] = particle;
                retained.add(particle);
                if (shape.returning.delete(particle)) {
                    particle.handoffSpring = null;
                }
                const handoff = shape.recruitment?.outgoing.get(particle);
                if (handoff) {
                    handoff.index = i;
                    handoff.particle.setTarget(targets[i].x, targets[i].y);
                }
            }
        }

        if (shape.active) {
            for (const particle of shape.members) {
                if (!retained.has(particle)) {
                    const handoff = shape.recruitment?.outgoing.get(particle);
                    if (handoff) {
                        cancelRecruitment(this, shape, handoff);
                    }
                    this.returnShapeParticle(shape, particle);
                }
            }
        }

        for (let i = 0; i < targets.length; i++) {
            const { x, y } = targets[i];
            let particle = members[i];
            if (!particle) {
                particle = this.findNearestAvailableParticle(shape, x, y, candidates);
                this.particleOwners.set(particle, shape);
                if (shape.returning.delete(particle)) {
                    particle.handoffSpring = null;
                }
                members[i] = particle;
                particle.setTarget(x, y);
            } else if (particle.targetX !== x || particle.targetY !== y || !shape.active) {
                particle.setTarget(x, y);
            }
        }
        shape.members = members;
        shape.slots = slots;
        shape.active = true;
        if (shape.recruitment) {
            shape.recruitment.remaining = members.length;
        }
        if (shape.realTimeRecruitment) {
            shape.realTimeRecruitment.remaining = members.length;
            shape.realTimeRecruitment.waitingForParticles = false;
        }
        return true;
    }

    setShapeRecruitment(id, mode) {
        const shape = this.shapes.get(id);
        if (!shape?.active) {
            return;
        }
        const settled = mode === "settled";
        const dynamic = mode === "dynamic" || mode === true || settled;
        const realTime = mode === "real-time";
        if (!settled) {
            invalidateSettledRecruitment(this, shape);
            shape.settledRecruitment = null;
        }
        if (!dynamic && shape.recruitment) {
            for (const handoff of shape.recruitment.incoming.values()) {
                cancelRecruitment(this, shape, handoff);
            }
            shape.recruitment = null;
        }
        if (!realTime && shape.realTimeRecruitment) {
            shape.realTimeRecruitment = null;
            for (const particle of shape.members) {
                particle.handoffSpring = null;
            }
        }
        if (dynamic) {
            shape.recruitment ??= createRecruitment(shape.members.length, this.particleAvailabilityVersion);
            if (settled) shape.settledRecruitment ??= createSettledRecruitment();
        } else if (realTime) {
            shape.realTimeRecruitment ??= createRealTimeRecruitment(shape.members.length, this.particleAvailabilityVersion);
        }
    }

    setShapeRecruitmentInteraction(id, interacting) {
        setSettledInteraction(this, this.shapes.get(id), interacting);
    }

    translateShape(id, dx, dy) {
        const shape = this.shapes.get(id);
        if (!shape?.active || !Number.isFinite(dx) || !Number.isFinite(dy)) {
            return false;
        }
        if (dx !== 0 || dy !== 0) {
            invalidateSettledRecruitment(this, shape);
            for (const particle of shape.members) {
                particle.setTarget(particle.targetX + dx, particle.targetY + dy);
            }
            if (shape.recruitment) {
                shape.recruitment.offsetX += dx;
                shape.recruitment.offsetY += dy;
                for (const particle of shape.recruitment.incoming.keys()) {
                    particle.setTarget(particle.targetX + dx, particle.targetY + dy);
                }
            }
            if (shape.realTimeRecruitment) {
                shape.realTimeRecruitment.remaining = shape.members.length;
                shape.realTimeRecruitment.waitingForParticles = false;
            }
        }
        return true;
    }

    findNearestAvailableParticle(shape, x, y, candidates = null) {
        let nearest = null;
        let nearestDistance = Infinity;

        // Grid order breaks ties. Only this shape may reclaim its returning dots.
        for (const particle of candidates ?? this.particles) {
            const owner = this.particleOwners.get(particle);
            if (owner && (owner !== shape || !shape.returning.has(particle))) {
                continue;
            }
            const dx = particle.homeX - x;
            const dy = particle.homeY - y;
            const distance = dx * dx + dy * dy;
            if (nearest === null || distance < nearestDistance) {
                nearest = particle;
                nearestDistance = distance;
            }
        }
        return nearest;
    }

    returnShapeParticle(shape, particle, brightness = shape.dissolve ? particle.handoffGlow ?? 1 : 0) {
        particle.returnHome();
        particle.handoffSpring = null;
        particle.handoffGlow = null;
        shape.returning.set(particle, brightness);
    }

    releaseShape(id) {
        const shape = this.shapes.get(id);
        if (!shape?.active) {
            return;
        }
        this.setShapeRecruitment(id, false);
        for (const particle of shape.members) {
            this.returnShapeParticle(shape, particle);
        }
        shape.active = false;
    }

    drawParticles(shapeLayers) {

        for (const particle of this.particles) {

            const assignedShape = this.particleOwners.get(particle);
            // A staged candidate stays on the background layer until its handoff starts.
            const owner = assignedShape?.settledRecruitment?.prepared.has(particle) ? null : assignedShape;
            const visual = !owner && particle.visual;
            const layer = owner && shapeLayers?.get(owner.id);
            const position = layer?.renderPositions?.get(particle);
            if (layer?.renderPositions && !position) continue;
            const ctx = layer?.context ?? this.ctx;
            const shapeColor = layer?.color ?? this.shapeColor;
            const glow = particle.handoffGlow ?? owner?.recruitment?.incoming.get(particle)?.glow ?? owner?.returning.get(particle);
            ctx.fillStyle = owner && glow === undefined ? shapeColor : visual ? visual.color : particle.color;
            ctx.globalAlpha = (visual ? visual.opacity : particle.opacity) * (layer?.opacity ?? 1);

            ctx.beginPath();

            ctx.arc(
                position ? position.x : particle.x,
                position ? position.y : particle.y,
                visual ? visual.radius : particle.radius,
                0,
                Math.PI * 2
            );

            ctx.fill();

            if (glow > 0) {
                ctx.fillStyle = shapeColor;
                ctx.globalAlpha = particle.opacity * glow * (layer?.opacity ?? 1);
                ctx.fill();
            }
        }

        this.ctx.globalAlpha = 1;
        if (shapeLayers) {
            for (const { context } of shapeLayers.values()) {
                if (context) {
                    context.globalAlpha = 1;
                }
            }
        }
    }

    setPointer(x, y) {

        this.pointer.x = x;
        this.pointer.y = y;
        this.pointer.active = true;
    }

    clearPointer() {

        this.pointer.active = false;
    }
    
}
