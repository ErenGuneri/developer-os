import { projects } from "../apps/projects/projectData.js";

const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const translate = (x, y) => `translate3d(${x}px,${y}px,0)`;

// The visual canvas retains its intrinsic resolution. The native scrollport
// retains its height. Only the projected pose and reading layers move.
export class DetailScroll {
    constructor(level, title, wake) {
        this.level = level;
        this.progress = 0;
        const { article, item, element } = level;
        this.pane = document.createElement("div");
        this.pane.className = "model-pane";
        this.layer = document.createElement("div");
        this.layer.className = "reading-layer";
        this.layer.innerHTML = `
            <div class="reading-backdrop"></div>
            <div class="story-heading">
                <div class="story-index"></div>
                <button type="button" class="story-jump" aria-controls="model-credits">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v17m-7-7 7 7 7-7"/></svg>
                </button>
            </div>
            <div class="scroll-mark" aria-hidden="true"></div>`;
        this.backdrop = this.layer.querySelector(".reading-backdrop");
        element.append(this.backdrop);
        this.heading = this.layer.querySelector(".story-heading");
        this.heading.firstElementChild.textContent = "Project " + String(projects.indexOf(item) + 1).padStart(2, "0");
        this.jump = this.heading.querySelector("button");
        this.jump.before(title);
        this.mark = this.layer.querySelector(".scroll-mark");
        this.fade = new Animation(new KeyframeEffect(this.mark, [
            { opacity: 0.9 }, { opacity: 0.9, offset: 0.45 }, { opacity: 0 }
        ]));
        article.classList.add("story");
        article.tabIndex = 0;
        article.id = "model-credits";
        article.setAttribute("aria-label", item.title + " credits");
        article.innerHTML = '<div class="story-track"><div class="story-copy"><h3>Credits</h3></div></div>';
        this.track = article.firstElementChild;
        this.copy = this.track.firstElementChild;
        for (const credit of item.credits) {
            const section = document.createElement("section");
            const text = document.createElement("p");
            // Keep the registry's attribution and links. Promote the subject
            // of each creature credit to a heading if the record has one.
            const parts = /^(Lumiraptor|Skywhale) (?:— |is )(.+)$/.exec(credit.text);
            if (parts) {
                const name = document.createElement("h4");
                name.textContent = parts[1];
                section.append(name);
                text.textContent = parts[2][0].toUpperCase() + parts[2].slice(1);
            } else text.textContent = credit.text;
            section.append(text);
            this.copy.append(section);
            for (const link of credit.links ?? []) {
                const anchor = document.createElement("a");
                anchor.textContent = link.label;
                anchor.href = link.url;
                section.append(anchor);
            }
        }
        this.layer.append(article);
        element.append(this.pane, this.layer);

        this.jump.onclick = () => this.scrollTo(this.progress > 0.5 ? 0 : this.range);
        article.addEventListener("scroll", () => {
            this.dirty = true;
            this.signal = true;
            wake();
        }, { passive: true });
        // Text reflow and font changes can change the indicator's travel.
        new ResizeObserver(() => {
            this.measure = true;
            wake();
        }).observe(this.track);
        this.bindInput(article);
    }

    scrollTo(top) {
        this.level.article.scrollTo({ top, behavior: this.reduced ? "instant" : "smooth" });
    }

    bindInput(article) {
        article.addEventListener("pointerdown", event => {
            if (!event.isPrimary || event.button !== 0 || event.target.closest(".story-copy")) return;
            const view = this.showcase?.view;
            if (this.showcase?.phase !== "model" || !view?.canDraw) return;
            const bounds = this.pane.getBoundingClientRect();
            const { clientX: x, clientY: y } = event;
            if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return;
            this.gesture = { origin: event, view, touch: event.pointerType === "touch", canTap: this.progress >= 0.8 };
        });
        article.addEventListener("pointermove", event => {
            const gesture = this.gesture;
            if (!gesture || gesture.origin.pointerId !== event.pointerId) return;
            const { origin, view, touch } = gesture;
            const x = Math.abs(event.clientX - origin.clientX), y = Math.abs(event.clientY - origin.clientY);
            if (!gesture.owner && Math.hypot(x, y) >= 9) {
                // pan-y keeps native scrolling available, including momentum and cancellation.
                if (touch && x < y * 1.15) gesture.owner = "scroll";
                else {
                    view.beginDrag(event, { capture: origin.target, yawOnly: touch, origin });
                    gesture.owner = view.drag?.id === event.pointerId ? "rotate" : "ignored";
                }
            }
            if (gesture.owner === "rotate") view.movePointer(event);
        });
        article.addEventListener("pointerup", event => {
            const gesture = this.gesture;
            if (!gesture || gesture.origin.pointerId !== event.pointerId) return;
            const { origin, view, owner, canTap } = gesture;
            this.gesture = null;
            if (owner === "rotate") view.endDrag(event);
            if (!owner && canTap && event.timeStamp - origin.timeStamp < 450 &&
                Math.hypot(event.clientX - origin.clientX, event.clientY - origin.clientY) < 9) this.scrollTo(0);
        });
        for (const type of ["pointercancel", "lostpointercapture"]) {
            article.addEventListener(type, event => {
                if (this.gesture?.origin.pointerId === event.pointerId) this.cancelGesture();
            });
        }
        article.addEventListener("pointerleave", () => {
            if (!this.gesture?.owner) this.cancelGesture();
        });
        window.addEventListener("pointerdown", event => {
            if (event.pointerType === "touch" && !event.isPrimary) this.cancelGesture();
        }, true);
        window.addEventListener("blur", () => this.cancelGesture());
    }

    cancelGesture() {
        const gesture = this.gesture;
        this.gesture = null;
        if (gesture?.owner === "rotate") gesture.view.endDrag(gesture.origin, true);
    }

    stopScroll() {
        this.cancelGesture();
        const { article } = this.level;
        article.scrollTo({ top: article.scrollTop, behavior: "instant" });
    }

    layout(width, height, settings) {
        const side = width >= 450 && width > height * 1.3;
        const compact = height < 400;
        const overlay = matchMedia("(orientation: landscape) and (max-height: 460px)").matches;
        const gutter = Math.min(32, Math.round(width * 0.065));
        const w = Math.round(side ? width * 0.5 : width);
        const h = Math.round(Math.min(height, height * settings.showcaseHeight / 100 * (side ? 1.5 : 1)));
        const size = Math.min(w, h);
        // Reserve space for the title even at the lab's largest scale and X offset.
        const minScale = Math.min(130, width * 0.42) / size;
        const scale = Math.min(0.82, width * 0.5 / size, Math.max(settings.dockScale, minScale));
        const top = side ? (height - h) / 2 : 0;
        const radius = size * scale / 2;
        const titleLimit = width * (side ? 0.34 : 0.49);
        const desiredX = (side ? width * 0.16 : radius) + settings.dockX;
        const dockX = Math.max(radius - 10, Math.min(desiredX, titleLimit - radius * 0.92));
        const dockY = Math.max(radius - 10, radius + settings.dockY + (side ? 42 : 0));
        const titleTop = side ? height * 0.37 : Math.min(height - 115, h - Math.min(settings.overlap, h * 0.16));
        const titleLeft = side ? width * 0.5 - settings.overlap / 2 : gutter;
        const endLeft = side ? titleLimit : dockX + radius * 0.92;
        const endTop = side ? 46 : Math.max(8, dockY - 24);
        const initial = titleTop + (compact ? 74 : 88);
        const reading = side ? 122 : Math.max(endTop + 70, dockY + radius * 1.02);
        const final = Math.min(height - 95, Math.max(endTop + 66, mix(initial, reading, settings.expansionStrength)));
        this.geometry = { w, h, top, dockX, dockY, titleTop, titleLeft, endLeft, endTop, initial, final, side, scale };
        this.settings = settings;
        this.diameter = Math.min(330, size * 0.78);
        const oldRange = this.range;
        this.range = settings.scrollRange;
        this.layer.toggleAttribute("data-wide", side);
        this.backdrop.toggleAttribute("data-wide", side);
        this.layer.style.setProperty("--gutter", gutter + "px");
        this.layer.style.setProperty("--range", this.range + "px");
        this.fade.effect.updateTiming({ duration: settings.indicatorFade / 0.55 });
        this.layer.style.setProperty("--reading-top", (final - 10) + "px");
        this.layer.style.setProperty("--reading-bottom", overlay ? "44px" : "0px");
        this.copy.style.width = side ? (width - titleLeft - gutter) + "px" : "100%";
        this.heading.style.fontSize = Math.min(34, width * 0.085, side ? width * 0.045 : 34, compact ? 26 : 34) + "px";
        Object.assign(this.pane.style, { width: w + "px", height: h + "px" });
        this.measure = true;
        if (oldRange && oldRange !== this.range && this.level.article.isConnected) {
            const tail = Math.max(0, this.offset - oldRange);
            this.level.article.scrollTop = this.progress * this.range + tail;
        }
        this.apply(this.progress);
    }

    open() {
        this.level.article.scrollTop = this.offset = 0;
        this.signal = false;
        this.fade.cancel();
        this.measure = true;
        this.apply(0);
    }

    update(reduced) {
        if (this.reduced !== reduced) this.dirty = true;
        this.reduced = reduced;
        if (!this.dirty && !this.measure) return false;
        const { article } = this.level;
        const offset = this.offset = Math.max(0, article.scrollTop);
        if (this.measure) {
            this.extent = Math.max(1, article.scrollHeight - article.clientHeight);
            this.travel = Math.max(0, article.clientHeight - this.geometry.final + 10 - 48);
        }
        this.measure = this.dirty = false;
        this.apply(clamp(offset / this.range));
        this.mark.style.transform = translate(0, this.travel * clamp(offset / this.extent));
        if (this.signal && !this.level.element.inert) {
            this.fade.currentTime = 0;
            this.fade.play();
        }
        this.signal = false;
        return true;
    }

    apply(progress) {
        const { w, h, top, dockX, dockY, titleTop, titleLeft, endLeft, endTop, initial, final, side, scale } = this.geometry;
        const s = this.settings;
        const level = this.level;
        this.progress = progress;
        const p = this.reduced ? progress : progress * progress * (3 - 2 * progress);
        this.scale = mix(1, scale, p);
        level.cx = mix(w / 2, dockX, p);
        level.cy = mix(top + h / 2, dockY, p);
        level.core = this.diameter * this.scale / 2;
        this.pane.style.transform = translate(level.cx - w * this.scale / 2, level.cy - h * this.scale / 2)
            + ` scale(${this.scale})`;

        const titleX = mix(titleLeft, endLeft, 1 - (1 - p) ** (1 + s.titleShift));
        const titleY = mix(titleTop, endTop, p) + (side ? 0 : 56 * p * (1 - p));
        this.heading.style.transform = translate(titleX, titleY) + ` scale(${mix(1, side ? 0.92 : 0.64, p)})`;
        // Native scrolling consumes the first range pixels. Compensate just
        // the difference between that range and the measured rise of the copy.
        const copyY = mix(initial, final, p);
        this.copy.style.transform = translate(side ? mix(titleLeft, endLeft, p) : 0,
            copyY - final - this.range * (1 - progress));
        this.backdrop.style.transform = side ? translate(titleX - 64, 0) : translate(0, Math.max(titleY - 76, copyY - 190));
        this.shade = s.backdrop * (0.89 + p * 0.11);
        this.backdrop.style.opacity = this.shade;
        const returning = progress > 0.5;
        this.jump.setAttribute("aria-label", returning ? "Return to showcase" : "Read credits");
        this.jump.style.rotate = (180 * p) + "deg";
    }
}
