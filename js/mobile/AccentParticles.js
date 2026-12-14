const tau = Math.PI * 2;
const resolution = 4;

export class AccentParticles {
    configure(settings, element) {
        const { accent, accentRendering, glowIntensity, glowSpread, packetRadius } = settings;
        const soft = accentRendering === "Soft Glow" && glowIntensity > 0;
        this.color = accent;
        this.radius = packetRadius;
        this.soft = soft;
        this.spread = glowSpread;
        const rgb = Number.parseInt(accent.slice(1), 16);
        const shadow = `rgba(${rgb >> 16}, ${(rgb >> 8) & 255}, ${rgb & 255}, ${glowIntensity})`;
        element.toggleAttribute("data-accent-glow", soft);
        element.style.setProperty("--accent-halo", shadow);
        if (!soft) return;
        const key = `${accent}/${glowIntensity}/${glowSpread}/${packetRadius}`;
        if (key === this.key) return;
        this.key = key;
        const sprite = this.sprite ??= document.createElement("canvas");
        // Canvas shadowBlur is twice the Gaussian standard deviation.
        const side = Math.ceil((packetRadius + glowSpread * 4) * resolution) * 2;
        sprite.width = sprite.height = side;
        const ctx = sprite.getContext("2d");
        ctx.shadowColor = shadow;
        ctx.shadowBlur = 2 * glowSpread * resolution;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(side / 2, side / 2, packetRadius * resolution, 0, tau);
        ctx.fill();
    }

    outline(button, diameter, perspective = 1) {
        // Convert screen pixels to units in the outlines' 100×100 SVG viewBox.
        if (this.soft && diameter > 0) button.style.setProperty("--accent-blur", `${this.spread * perspective * 100 / diameter}px`);
    }

    draw(ctx, x, y, scale = 1) {
        if (this.soft) {
            const side = this.sprite.width / resolution * scale;
            ctx.drawImage(this.sprite, x - side / 2, y - side / 2, side, side);
            return;
        }
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(x, y, this.radius * scale, 0, tau);
        ctx.fill();
    }
}
