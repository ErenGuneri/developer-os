import { Particle, ParticleState } from "./Particle.js";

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
        this.reactiveDamping = 15;
        
    }

    update(deltaTime) {

        for (const particle of this.particles) {

            this.updatePointerInteraction(particle);

            const isReactive =
                particle.state === ParticleState.REACTIVE;

            const stiffness = isReactive
                ? this.reactiveStiffness
                : this.springStiffness;

            const damping = isReactive
                ? this.reactiveDamping
                : this.springDamping;

            particle.update(
                deltaTime,
                stiffness,
                damping
            );
        }
    }

    updatePointerInteraction(particle) {

        // Protect particles with assigned targets
        const targetsHome =
            particle.targetX === particle.homeX &&
            particle.targetY === particle.homeY;

        if (particle.state === ParticleState.SEEK) {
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

        this.width = this.canvas.clientWidth;
        this.height = this.canvas.clientHeight;

        this.canvas.width = Math.round(this.width * dpr);
        this.canvas.height = Math.round(this.height * dpr);

        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        this.generateGrid();
    }

    render() {
        this.ctx.clearRect(
            0,
            0,
            this.width,
            this.height
        );

        this.drawParticles();
    }

    generateGrid() {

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

    drawParticles() {

        for (const particle of this.particles) {

            this.ctx.fillStyle = particle.color;
            this.ctx.globalAlpha = particle.opacity;

            this.ctx.beginPath();

            this.ctx.arc(
                particle.x,
                particle.y,
                particle.radius,
                0,
                Math.PI * 2
            );

            this.ctx.fill();
        }

        this.ctx.globalAlpha = 1;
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