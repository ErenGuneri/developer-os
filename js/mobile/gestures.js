const slop = 9;
const tau = Math.PI * 2;

export function bindGestures(surface, network) {
    const contacts = new Set();
    const find = target => {
        const level = network.current;
        if (level.nodes.length && level.origin && level.hub.contains(target) &&
            (!network.transition || Number(level.hub.style.getPropertyValue("--return")) > 0)) return level.origin;
        if (!network.transition) return level.nodes.find(node => node.button.contains(target));
    };
    const activate = node => {
        if (!node) return;
        if (node === network.current.origin) network.back();
        else network.enter(node);
    };

    function cancel() {
        const pointer = network.pointer;
        if (!pointer) return;
        network.pointer = null;
        pointer.node?.button.classList.remove("pressed");
        if (surface.hasPointerCapture(pointer.id)) surface.releasePointerCapture(pointer.id);
        network.wake();
    }

    function angle(x, y) {
        const { cx, cy, rx, ry } = network.current;
        if (Math.hypot(x - cx, y - cy) < 22) return null;
        return Math.atan2((y - cy) / ry, (x - cx) / rx);
    }

    surface.addEventListener("pointerdown", event => {
        if (event.button !== 0) return;
        const node = find(event.target);
        if (network.transition && !node) return;
        contacts.add(event.pointerId);
        if (!event.isPrimary || contacts.size > 1) {
            cancel();
            return;
        }
        const rect = surface.getBoundingClientRect();
        const x = event.clientX - rect.left, y = event.clientY - rect.top;
        network.ripple(x, y);
        if (!network.current.nodes.length) return;
        network.current.stopCamera();
        network.pointer = {
            id: event.pointerId, node, rect, x, y, startX: x, startY: y,
            lastX: x, lastY: y, angle: angle(x, y), time: event.timeStamp,
            dragging: false, speed: 0, pitchSpeed: 0
        };
        node?.button.classList.add("pressed");
        surface.setPointerCapture(event.pointerId);
        network.wake();
    });

    function move(event) {
        const p = network.pointer;
        if (event.pointerId !== p?.id) return;
        p.x = event.clientX - p.rect.left;
        p.y = event.clientY - p.rect.top;
        if (!p.dragging && Math.hypot(p.x - p.startX, p.y - p.startY) < slop) return;
        p.dragging = true;
        p.node?.button.classList.remove("pressed");
        if (network.transition) return;
        if (network.settings.layout === "Constellation") {
            const sensitivity = network.settings.sensitivity * 2.3 / Math.min(network.width, network.height);
            const yaw = (p.lastX - p.x) * sensitivity;
            const pitch = (p.lastY - p.y) * sensitivity;
            if (yaw || pitch) {
                const before = network.current.pitch;
                turn(network.current, yaw, pitch);
                const dt = Math.max(0.008, (event.timeStamp - p.time) / 1000);
                p.speed = momentum(p.speed, yaw / dt);
                p.pitchSpeed = momentum(p.pitchSpeed, (network.current.pitch - before) / dt);
                p.lastX = p.x;
                p.lastY = p.y;
                p.time = event.timeStamp;
            }
            network.wake();
            return;
        }
        const next = angle(p.x, p.y);
        if (next !== null && p.angle !== null) {
            const delta = (next - p.angle + 1.5 * tau) % tau - Math.PI;
            const step = delta * network.settings.sensitivity;
            network.current.angle += step;
            if (step) {
                const speed = step / Math.max(0.008, (event.timeStamp - p.time) / 1000);
                p.speed = momentum(p.speed, speed);
                p.time = event.timeStamp;
            }
        } else p.speed = 0;
        p.angle = next;
        network.wake();
    }
    surface.addEventListener("pointermove", move);
    window.addEventListener("pointerup", event => {
        contacts.delete(event.pointerId);
        const p = network.pointer;
        if (event.pointerId !== p?.id) return;
        move(event);
        cancel();
        if (!p.dragging && p.node) activate(p.node);
        else if (!network.transition && !network.reduced && event.timeStamp - p.time < 90) {
            if (network.settings.layout === "Constellation") {
                network.current.yawVelocity = p.speed;
                network.current.pitchVelocity = p.pitchSpeed;
            } else network.current.velocity = p.speed;
        }
    });
    window.addEventListener("pointercancel", event => {
        contacts.delete(event.pointerId);
        if (event.pointerId === network.pointer?.id) cancel();
    });
    surface.addEventListener("lostpointercapture", event => {
        if (event.pointerId === network.pointer?.id) cancel();
    });
    // Pointer activation is decided on release. Preserve native keyboard and AT clicks.
    surface.addEventListener("click", event => {
        if (!event.detail && !network.pointer) activate(find(event.target));
    });
    surface.addEventListener("contextmenu", event => {
        if (network.pointer) {
            event.preventDefault();
            cancel();
        }
    });
    function reset() {
        contacts.clear();
        cancel();
    }
    window.addEventListener("blur", reset);
    return reset;
}
import { turn } from "./Constellation.js";


function momentum(previous, speed) {
    return previous * 0.55 + 0.45 * Math.max(-6, Math.min(6, speed));
}
