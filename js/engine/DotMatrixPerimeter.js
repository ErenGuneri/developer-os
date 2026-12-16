export function createRectangleTargets(x, y, columns, rows, spacing, height = rows * spacing) {
    const targets = [];
    const right = x + columns * spacing;
    const bottom = y + height;
    const rowSpacing = height / rows;
    addEdge(targets, x, y, spacing, 0, columns, "top", "top-left", "top-right");
    addEdge(targets, right, y, 0, rowSpacing, rows, "right", "top-right", "bottom-right");
    addEdge(targets, right, bottom, -spacing, 0, columns, "bottom", "bottom-right", "bottom-left");
    addEdge(targets, x, bottom, 0, -rowSpacing, rows, "left", "bottom-left", "top-left");
    return targets;
}

function addEdge(targets, x, y, dx, dy, steps, edge, start, end) {
    // The next edge owns the end corner. Interior slots are measured from their nearest corner.
    for (let i = 0; i < steps; i++) {
        let slot = start;
        if (i > 0) {
            const fromEnd = steps - i;
            slot = i <= fromEnd ? `${edge}:${start}:${i}` : `${edge}:${end}:${fromEnd}`;
        }
        targets.push({ x: x + dx * i, y: y + dy * i, slot });
    }
}
