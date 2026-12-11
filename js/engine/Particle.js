export const ParticleState = Object.freeze({
    IDLE: "idle",
    SEEK: "seek",
    RETURNING: "returning",
    REACTIVE: "reactive"
});

export class Particle {

    constructor(x, y, radius, color) {

        // Home position
        this.homeX = x;
        this.homeY = y;

        // Current position
        this.x = x;
        this.y = y;

        // Target position
        this.targetX = x;
        this.targetY = y;

        // Velocity
        this.velocityX = 0;
        this.velocityY = 0;

        // Visual properties
        this.radius = radius;
        this.color = color;
        this.opacity = 1;
        this.originalVisual = Object.freeze({ color, opacity: this.opacity, radius });
        this.visual = null;
        this.handoffGlow = null;
        this.handoffSpring = null;

        // Behavior
        this.state = ParticleState.IDLE;
    }

    setTarget(x, y) {

        this.targetX = x;
        this.targetY = y;

        this.state = ParticleState.SEEK;
    }

    setReactiveTarget(x, y) {

        this.targetX = x;
        this.targetY = y;

        this.state = ParticleState.REACTIVE;
    }

    returnHome() {

        this.setTarget(this.homeX, this.homeY);

        this.state = ParticleState.RETURNING;
    }

    update(deltaTime, stiffness, damping) {

        if (
            this.state === ParticleState.IDLE ||
            deltaTime <= 0
        ) {
            return;
        }

        // Physics substepping
        const maxStep = 1 / 120;
        const steps = Math.ceil(deltaTime / maxStep);
        const dt = deltaTime / steps;

        for (let i = 0; i < steps; i++) {

            // Spring acceleration
            const accelerationX =
                (this.targetX - this.x) * stiffness -
                this.velocityX * damping;

            const accelerationY =
                (this.targetY - this.y) * stiffness -
                this.velocityY * damping;

            // Update velocity
            this.velocityX += accelerationX * dt;
            this.velocityY += accelerationY * dt;

            // Update position
            this.x += this.velocityX * dt;
            this.y += this.velocityY * dt;
        }

        // Settling thresholds
        const distance = Math.hypot(
            this.targetX - this.x,
            this.targetY - this.y
        );

        const velocity = Math.hypot(
            this.velocityX,
            this.velocityY
        );

        if (distance < 0.05 && velocity < 0.1) {

            this.x = this.targetX;
            this.y = this.targetY;

            this.velocityX = 0;
            this.velocityY = 0;

            if (this.state !== ParticleState.REACTIVE) {
                this.state = ParticleState.IDLE;
            }
        }
    }
}
