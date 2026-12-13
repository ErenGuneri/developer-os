export const windowFocusSettings = {
    activeBrightness: 232,
    inactiveBrightness: 158,
    focusFadeSeconds: 0.18
};
const settings = windowFocusSettings;

function borderColor(brightness) {
    const channel = Math.round(brightness);
    return `rgb(${channel}, ${channel}, ${channel})`;
}

export class WindowManager {
    constructor(engine, { getWorkspace, getWindowArea, status, preserveOnResize = false, launcherToggle = false }) {
        this.engine = engine;
        this.getWorkspace = getWorkspace;
        this.getWindowArea = getWindowArea;
        this.status = status;
        this.preserveOnResize = preserveOnResize;
        this.launcherToggle = launcherToggle;
        this.stack = [];
        this.activeWindow = null;
        this.shapeLayers = new Map();
    }

    register(preview, { launcher, label, closeButton = null, size }) {
        const { panel } = preview;
        const wrapper = panel.parentElement;
        const canvas = wrapper.querySelector(".window-border");
        const titlebar = panel.querySelector(".window-titlebar");
        const entry = {
            preview, wrapper, canvas, launcher, closeButton, label, size,
            index: this.stack.length,
            layer: { context: null, color: borderColor(settings.inactiveBrightness) },
            brightness: settings.inactiveBrightness,
            maximizeButton: titlebar.querySelector('[data-window-action="maximize"]'),
            minimized: false,
            focusOnReveal: false
        };
        this.stack.push(entry);
        preview.beforeResize = () => this.beforeWindowGeometry?.();
        preview.beforeAllocation = count => this.beforeWindowParticles?.(panel.id, count);
        this.shapeLayers.set(panel.id, entry.layer);

        launcher.addEventListener("click", () => this.activateLauncher(entry));
        closeButton?.addEventListener("click", () => this.hide(entry, false));
        titlebar.querySelector('[data-window-action="minimize"]')
            .addEventListener("click", () => this.hide(entry, true));
        entry.maximizeButton.addEventListener("click", () => this.toggleMaximized(entry));
        titlebar.querySelector('[data-window-action="close"]')
            .addEventListener("click", () => this.hide(entry, false));

        panel.addEventListener("pointerdown", (event) => {
            entry.focusOnReveal = false;
            this.focus(entry);
            const control = event.target.closest("button, input, textarea, select, label, a[href], [tabindex], [contenteditable]");
            if (preview.isOpen && (!control || control === panel)) {
                panel.focus({ preventScroll: true });
            }
        });
        panel.addEventListener("focusin", () => {
            entry.focusOnReveal = false;
            this.focus(entry);
        });
        this.syncControls(entry);
        this.syncStack();
        return entry;
    }

    focus(entry) {
        if (this.fullscreen?.entry && this.fullscreen.entry !== entry) return;
        if (!entry.preview.isOpen || this.activeWindow === entry) {
            return;
        }

        this.stack.splice(this.stack.indexOf(entry), 1);
        this.stack.push(entry);
        this.activeWindow = entry;
        this.syncStack();
    }

    syncStack() {
        for (let i = 0; i < this.stack.length; i++) {
            const entry = this.stack[i];
            entry.wrapper.style.zIndex = i + 1;
            entry.preview.panel.dataset.active = String(entry === this.activeWindow);
            entry.launcher.dataset.active = String(entry === this.activeWindow);
        }
    }

    syncControls(entry) {
        const { preview, label, minimized, launcher, closeButton, maximizeButton } = entry;
        launcher.dataset.windowState = preview.isOpen ? "open" : minimized ? "minimized" : "closed";
        launcher.setAttribute("aria-expanded", String(preview.isOpen));
        if (closeButton) {
            launcher.disabled = preview.isOpen;
            launcher.textContent = `${minimized ? "Restore" : "Open"} ${label}`;
            closeButton.disabled = !preview.isOpen && !minimized;
        }
        preview.panel.dataset.maximized = String(preview.isMaximized);
        const action = `${preview.isMaximized ? "Restore" : "Maximize"} window ${label}`;
        maximizeButton.setAttribute("aria-label", action);
        maximizeButton.title = action;
    }

    activateLauncher(entry) {
        if (entry.launcher.disabled || entry.launcher.closest("[inert]")) return;
        if (this.launcherToggle && this.fullscreen?.entry) return;
        if (this.launcherToggle && !entry.closeButton && entry.preview.isOpen && this.activeWindow === entry) {
            this.hide(entry, true);
        } else this.open(entry);
    }

    open(entry) {
        if (this.fullscreen?.entry && this.fullscreen.entry !== entry) return;
        if (entry.preview.isOpen) {
            this.focus(entry);
            if (entry.preview.panel.inert) {
                entry.focusOnReveal = true;
            } else {
                entry.preview.panel.focus({ preventScroll: true });
            }
            return;
        }
        if (!this.show(entry, this.getWorkspace())) {
            this.status.textContent = "Not enough room or available particles for this window.";
            return;
        }

        this.status.textContent = "";
        entry.focusOnReveal = true;
        this.focus(entry);
    }

    show(entry, workspace) {
        this.beforeWindowGeometry?.();
        const area = this.getWindowArea(entry.index, workspace);
        if (!entry.preview.open(area, workspace, entry.size)) {
            return false;
        }

        const { canvas, pixelRatio } = this.engine;
        entry.canvas.width = canvas.width;
        entry.canvas.height = canvas.height;
        const context = entry.canvas.getContext("2d");
        context?.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        entry.layer.context = context;
        entry.canvas.hidden = false;
        entry.minimized = false;
        this.syncControls(entry);
        return true;
    }

    releaseLayer(entry) {
        entry.layer.context = null;
        entry.canvas.hidden = true;
        entry.canvas.width = 0;
        entry.canvas.height = 0;
    }

    hide(entry, minimize) {
        this.fullscreen?.onHide(entry);
        if (!entry.preview.isOpen && !entry.minimized) {
            return;
        }

        entry.preview.close();
        entry.minimized = minimize;
        entry.focusOnReveal = false;
        this.releaseLayer(entry);
        this.status.textContent = "";
        this.syncControls(entry);

        if (this.activeWindow === entry) {
            this.activeWindow = null;
            for (let i = this.stack.length - 1; i >= 0; i--) {
                if (this.stack[i].preview.isOpen) {
                    this.activeWindow = this.stack[i];
                    break;
                }
            }
            this.syncStack();
        }
        entry.launcher.focus({ preventScroll: true });
    }

    toggleMaximized(entry) {
        if (this.fullscreen) { this.fullscreen.toggle(entry); return; }
        this.beforeWindowGeometry?.();
        if (!entry.preview.isOpen) {
            return;
        }
        this.focus(entry);
        if (entry.preview.toggleMaximized()) {
            this.status.textContent = "";
            this.syncControls(entry);
        } else {
            this.status.textContent = "Not enough room or available particles to change the window size.";
        }
    }

    resize() {
        const openWindows = this.preserveOnResize ? this.stack.filter(({ preview }) => preview.isOpen).reverse() : [];
        this.activeWindow = null;
        for (const entry of this.stack) {
            entry.preview.reset(this.preserveOnResize);
            if (!this.preserveOnResize) {
                entry.minimized = false;
            }
            entry.focusOnReveal = false;
            this.releaseLayer(entry);
            this.syncControls(entry);
        }

        const workspace = this.getWorkspace();
        let minimizedOnResize = false;
        for (const entry of openWindows) {
            if (this.show(entry, workspace)) {
                this.activeWindow ??= entry;
            } else {
                entry.minimized = true;
                minimizedOnResize = true;
                this.syncControls(entry);
            }
        }
        if (minimizedOnResize) {
            this.status.textContent = "Some windows were minimized to fit the available desktop.";
        }
        this.syncStack();
    }

    setRecruitment(mode) {
        for (const { preview } of this.stack) {
            preview.setRecruitment(mode);
        }
    }

    endGestures() {
        for (const { preview } of this.stack) {
            preview.endGesture();
        }
    }

    update(deltaTime) {
        const camera = this.engine.camera;
        if (camera && this.cameraVersion !== camera.version) {
            for (const { preview } of this.stack) if (preview.geometry) preview.applyPosition();
            this.cameraVersion = camera.version;
        }
        const step = deltaTime * (settings.activeBrightness - settings.inactiveBrightness) / settings.focusFadeSeconds;
        for (const entry of this.stack) {
            entry.preview.update(deltaTime);
            const active = entry === this.activeWindow;
            if (active && entry.focusOnReveal && !entry.preview.panel.inert) {
                entry.focusOnReveal = false;
                entry.preview.panel.focus({ preventScroll: true });
            }
            const target = active ? settings.activeBrightness : settings.inactiveBrightness;
            const diff = target - entry.brightness;
            if (diff !== 0) {
                entry.brightness += Math.sign(diff) * Math.min(Math.abs(diff), step);
                entry.layer.color = borderColor(entry.brightness);
            }
        }
        this.fullscreen?.update(deltaTime);
    }
}
