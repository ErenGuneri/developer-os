const slop = 9;
const tau = Math.PI * 2;

export function bindGestures(surface, network) {
    const contacts = new Set();
    const find = target => network.current.nodes.find(node => node.button.contains(target));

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
        if (event.button !== 0 || network.transition || !network.current.nodes.length) return;
        contacts.add(event.pointerId);
        if (!event.isPrimary || contacts.size > 1) {
            cancel();
            return;
        }
        const rect = surface.getBoundingClientRect();
        const x = event.clientX - rect.left, y = event.clientY - rect.top;
        const node = find(event.target);
        network.current.velocity = 0;
        network.pointer = {
            id: event.pointerId, node, rect, x, y, startX: x, startY: y,
            angle: angle(x, y), time: event.timeStamp, dragging: false, speed: 0
        };
        node?.button.classList.add("pressed");
        surface.setPointerCapture(event.pointerId);
        if (!network.reduced) network.field.ripple(x, y);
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
        const next = angle(p.x, p.y);
        if (next !== null && p.angle !== null) {
            const delta = (next - p.angle + 1.5 * tau) % tau - Math.PI;
            const step = delta * network.settings.sensitivity;
            network.current.angle += step;
            if (step) {
                const speed = step / Math.max(0.008, (event.timeStamp - p.time) / 1000);
                p.speed = p.speed * 0.55 + 0.45 * Math.max(-6, Math.min(6, speed));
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
        if (!p.dragging && p.node) network.enter(p.node);
        else if (!network.reduced && event.timeStamp - p.time < 90) network.current.velocity = p.speed;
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
        if (!event.detail && !network.pointer) network.enter(find(event.target));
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
