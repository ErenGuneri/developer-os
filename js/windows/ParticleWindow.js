import { createRectangleTargets } from "../engine/DotMatrixPerimeter.js";

const settings = {
    initialMaxWidth: 520,
    initialMaxHeight: 280,
    maxWidth: 720,
    maxHeight: 480,
    minWidth: 140,
    minHeight: 86,
    margin: 16,
    centerGap: 336,
    spacing: 10,
    maxMaximizedSpacing: 28,
    revealStart: 0.35,
    revealEnd: 0.92,
    fadeInSeconds: 0.22,
    fadeOutSeconds: 0.18
};

function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(value, maximum));
}

export function getWindowArea(index, width, height) {
    const minWidth = Math.ceil(settings.minWidth / settings.spacing) * settings.spacing + settings.margin * 2;
    const minHeight = Math.ceil(settings.minHeight / settings.spacing) * settings.spacing + settings.margin * 2;
    const fitsSideBySide = width >= minWidth * 2;
    const fitsStacked = height >= minHeight * 2;
    if (fitsSideBySide && (width >= minWidth * 3 || !fitsStacked)) {
        const gap = Math.min(settings.centerGap, width - minWidth * 2);
        const slotWidth = (width - gap) / 2;
        return { x: index * (slotWidth + gap), y: 0, width: slotWidth, height };
    }

    const gap = Math.max(0, Math.min(settings.centerGap, height - minHeight * 2));
    const slotHeight = (height - gap) / 2;
    return { x: 0, y: index * (slotHeight + gap), width, height: slotHeight };
}

export class ParticleWindow {
    constructor(engine, panel, { workspaceResize = false } = {}) {
        this.engine = engine;
        this.panel = panel;
        this.members = [];
        this.initialDistance = 0;
        this.opacity = 0;
        this.isOpen = false;
        this.recruitmentMode = "persistent";
        this.geometry = null;
        this.restoreGeometry = null;
        this.gesture = null;
        this.workspaceResize = workspaceResize;

        this.bindHandle(panel.querySelector(".window-titlebar"), false);
        this.bindHandle(panel.querySelector(".window-resize-handle"), true);
    }

    initialGeometry(area, size) {
        return this.fitGeometry(area, size?.width ?? settings.initialMaxWidth, size?.height ?? settings.initialMaxHeight,
            Infinity, size?.exactHeight);
    }

    fitGeometry(area, widthLimit, heightLimit, spacingLimit = Infinity, exactHeight = false) {
        const maxWidth = Math.min(widthLimit, area.width - settings.margin * 2);
        const maxHeight = Math.min(heightLimit, area.height - settings.margin * 2);
        this.beforeAllocation?.(2 * (Math.floor(maxWidth / settings.spacing) + Math.floor(maxHeight / settings.spacing)));
        const count = this.engine.getAvailableParticleCount(this.panel.id);
        if (count < 4) {
            return null;
        }

        // Use a common spacing for all four edges and keep the outline within the pool.
        const spacing = Math.max(settings.spacing, Math.ceil(2 * (maxWidth + maxHeight) / count));
        const columns = Math.floor(maxWidth / spacing);
        const rows = Math.floor(maxHeight / spacing);
        const width = columns * spacing;
        // Preserve the requested height while using the same number of border slots.
        const height = exactHeight && maxHeight === heightLimit && spacing === settings.spacing ? heightLimit : rows * spacing;
        if (spacing > spacingLimit || width < settings.minWidth || height < settings.minHeight) {
            return null;
        }

        const x = area.x + (area.width - width) / 2;
        const y = area.y + (area.height - height) / 2;
        return { x, y, columns, rows, spacing, height };
    }

    open(area, workspace, size) {
        const { engine, panel } = this;
        const geometry = this.isMaximized
            ? this.fitGeometry(workspace, Infinity, Infinity, settings.maxMaximizedSpacing)
            : this.geometry
                ? this.clampGeometry(this.geometry, workspace)
                : this.initialGeometry(area, size);
        if (geometry) this.beforeAllocation?.(2 * (geometry.columns + geometry.rows));
        if (!geometry || !this.formPerimeter(geometry.x, geometry.y, geometry.columns, geometry.rows, geometry.spacing, geometry.height)) {
            return false;
        }

        this.geometry = geometry;
        this.workspace = workspace;
        const bounds = engine.canvas.getBoundingClientRect();
        panel.style.left = `${bounds.left}px`;
        panel.style.top = `${bounds.top}px`;
        this.applyPosition();
        this.applySize();

        this.trackReveal();
        this.isOpen = true;
        panel.hidden = false;
        panel.inert = this.opacity === 0;
        if (this.opacity === 1) {
            engine.setShapeRecruitment(panel.id, this.recruitmentMode);
        }
        return true;
    }

    close() {
        this.endGesture();
        this.engine.releaseShape(this.panel.id);
        this.isOpen = false;
        this.members = [];
        this.panel.inert = true;
    }

    reset(preserveGeometry = false) {
        this.close();
        if (!preserveGeometry) {
            this.geometry = null;
            this.restoreGeometry = null;
        }
        this.opacity = 0;
        this.panel.style.opacity = "0";
        this.panel.hidden = true;
    }

    get isMaximized() {
        return this.presentationMaximized || this.restoreGeometry !== null;
    }

    toggleMaximized() {
        if (!this.isOpen) {
            return false;
        }

        const geometry = this.isMaximized
            ? this.clampGeometry(this.restoreGeometry, this.workspace)
            : this.fitGeometry(this.workspace, Infinity, Infinity, settings.maxMaximizedSpacing);
        if (!geometry || !this.formPerimeter(geometry.x, geometry.y, geometry.columns, geometry.rows, geometry.spacing, geometry.height)) {
            return false;
        }

        this.endGesture();
        this.restoreGeometry = this.isMaximized ? null : this.geometry;
        this.geometry = geometry;
        this.applyPosition();
        this.applySize();
        this.trackReveal();
        return true;
    }

    clampGeometry(geometry, workspace) {
        const { spacing } = geometry;
        const columns = Math.min(geometry.columns, Math.floor((workspace.width - settings.margin * 2) / spacing));
        const availableHeight = workspace.height - settings.margin * 2;
        const rows = Math.min(geometry.rows, Math.floor(availableHeight / spacing));
        const height = geometry.height <= availableHeight ? geometry.height : rows * spacing;
        if (columns * spacing < settings.minWidth || rows * spacing < settings.minHeight) {
            return null;
        }
        return {
            x: clamp(geometry.x, workspace.x + settings.margin, workspace.x + workspace.width - settings.margin - columns * spacing),
            y: clamp(geometry.y, workspace.y + settings.margin, workspace.y + workspace.height - settings.margin - height),
            columns, rows, spacing, height
        };
    }

    trackReveal() {
        if (this.opacity < 1) {
            this.members = this.engine.getShapeParticles(this.panel.id);
            this.initialDistance = Math.max(1, this.distanceToTargets());
        }
    }

    setRecruitment(mode) {
        this.recruitmentMode = mode;
        if (this.isOpen && this.opacity === 1) {
            this.engine.setShapeRecruitment(this.panel.id, mode);
            this.engine.setShapeRecruitmentInteraction(this.panel.id, Boolean(this.gesture));
        }
    }

    update(deltaTime) {
        if (this.panel.hidden || (this.isOpen && this.opacity === 1)) {
            return;
        }

        if (this.isOpen) {
            const progress = 1 - this.distanceToTargets() / this.initialDistance;
            const reveal = Math.min(1, Math.max(0,
                (progress - settings.revealStart) / (settings.revealEnd - settings.revealStart)
            ));
            const eased = reveal * reveal * (3 - 2 * reveal);
            this.opacity += Math.min(deltaTime / settings.fadeInSeconds, Math.max(0, eased - this.opacity));
            if (this.opacity === 1) {
                this.members = [];
                this.engine.setShapeRecruitment(this.panel.id, this.recruitmentMode);
            }
        } else {
            this.opacity = Math.max(0, this.opacity - deltaTime / settings.fadeOutSeconds);
        }

        this.panel.style.opacity = this.opacity;
        this.panel.inert = !this.isOpen || this.opacity === 0;
        this.panel.hidden = !this.isOpen && this.opacity === 0;
    }

    bindHandle(handle, resize) {
        handle.addEventListener("pointerdown", (event) => {
            if (this.engine.camera && (!this.engine.camera.isIdentity || this.engine.camera.transition)) return;
            if (!this.isOpen || this.opacity < 1 || this.isMaximized || this.gesture ||
                event.button !== 0 || event.target.closest("button")) {
                return;
            }

            try {
                handle.setPointerCapture(event.pointerId);
            } catch {
                return;
            }

            event.preventDefault();
            this.engine.clearPointer();
            const { x, y, columns, spacing, height } = this.geometry;
            this.gesture = {
                handle, resize, pointerId: event.pointerId,
                startX: event.clientX, startY: event.clientY,
                x, y, width: columns * spacing, height
            };
            this.engine.setShapeRecruitmentInteraction(this.panel.id, true);
        });
        handle.addEventListener("pointermove", (event) => this.moveGesture(event));
        handle.addEventListener("pointerup", (event) => {
            this.moveGesture(event);
            this.endGesture(event);
        });
        handle.addEventListener("pointercancel", (event) => this.endGesture(event));
        handle.addEventListener("lostpointercapture", (event) => this.endGesture(event));
    }

    moveGesture(event) {
        const gesture = this.gesture;
        if (!gesture || gesture.handle !== event.currentTarget || gesture.pointerId !== event.pointerId) {
            return;
        }

        const dx = event.clientX - gesture.startX;
        const dy = event.clientY - gesture.startY;
        if (gesture.resize) {
            this.resizeTo(gesture.width + dx, gesture.height + dy);
        } else {
            this.moveTo(gesture.x + dx, gesture.y + dy);
        }
    }

    endGesture(event) {
        const gesture = this.gesture;
        if (!gesture || (event && (gesture.handle !== event.currentTarget || gesture.pointerId !== event.pointerId))) {
            return;
        }
        this.gesture = null;
        this.engine.setShapeRecruitmentInteraction(this.panel.id, false);
        if (gesture.handle.hasPointerCapture(gesture.pointerId)) {
            gesture.handle.releasePointerCapture(gesture.pointerId);
        }
    }

    moveTo(x, y) {
        const geometry = this.geometry;
        const { columns, spacing, height } = geometry;
        const { workspace } = this;
        const nextX = clamp(x, workspace.x + settings.margin, workspace.x + workspace.width - settings.margin - columns * spacing);
        const nextY = clamp(y, workspace.y + settings.margin, workspace.y + workspace.height - settings.margin - height);
        if ((nextX !== geometry.x || nextY !== geometry.y) &&
            this.engine.translateShape(this.panel.id, nextX - geometry.x, nextY - geometry.y)) {
            geometry.x = nextX;
            geometry.y = nextY;
            this.applyPosition();
        }
    }

    resizeTo(width, height) {
        this.beforeResize?.();
        const geometry = this.geometry;
        const { x, y, spacing } = geometry;
        const maxWidth = Math.min(this.workspaceResize ? Infinity : Math.max(settings.maxWidth, geometry.columns * spacing),
            this.workspace.x + this.workspace.width - settings.margin - x);
        const maxHeight = Math.min(this.workspaceResize ? Infinity : Math.max(settings.maxHeight, geometry.rows * spacing),
            this.workspace.y + this.workspace.height - settings.margin - y);
        let columns = clamp(Math.round(width / spacing), Math.ceil(settings.minWidth / spacing), Math.floor(maxWidth / spacing));
        let rows = clamp(Math.round(height / spacing), Math.ceil(settings.minHeight / spacing), Math.floor(maxHeight / spacing));
        this.beforeAllocation?.(2 * (columns + rows));
        const maxSteps = Math.floor(this.engine.getAvailableParticleCount(this.panel.id) / 2);

        if (columns + rows > maxSteps) {
            // Respect requested shrinks without reducing either axis just to make the other grow.
            const minColumns = Math.max(Math.min(columns, geometry.columns), maxSteps - rows);
            const maxColumns = Math.min(columns, maxSteps - Math.min(rows, geometry.rows));
            columns = clamp(Math.round((maxSteps + columns - rows) / 2), minColumns, maxColumns);
            rows = maxSteps - columns;
        }

        const nextHeight = rows === geometry.rows && geometry.height <= maxHeight ? geometry.height : rows * spacing;
        if ((columns !== geometry.columns || rows !== geometry.rows || nextHeight !== geometry.height) &&
            this.formPerimeter(x, y, columns, rows, spacing, nextHeight)) {
            geometry.columns = columns;
            geometry.rows = rows;
            geometry.height = nextHeight;
            this.applySize();
        }
    }

    formPerimeter(x, y, columns, rows, spacing, height) {
        const targets = createRectangleTargets(x, y, columns, rows, spacing, height);
        return this.engine.formShape(this.panel.id, targets, { dissolve: true });
    }

    applyPosition() {
        const { x, y } = this.geometry;
        this.panel.style.transformOrigin = "0 0";
        this.panel.style.transform = this.engine.camera?.panelTransform(x, y) ?? `translate(${x}px, ${y}px)`;
    }

    applySize() {
        const { columns, spacing, height } = this.geometry;
        this.panel.style.width = `${columns * spacing}px`;
        this.panel.style.height = `${height}px`;
    }

    distanceToTargets() {
        let squaredDistance = 0;
        for (const particle of this.members) {
            const dx = particle.targetX - particle.x;
            const dy = particle.targetY - particle.y;
            squaredDistance += dx * dx + dy * dy;
        }
        return Math.sqrt(squaredDistance);
    }
}
