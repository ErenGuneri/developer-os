export function sampleImageMask(image, maxColumns, maxRows) {
    if (maxColumns < 1 || maxRows < 1) {
        return [];
    }

    const scale = Math.min(maxColumns / image.width, maxRows / image.height, 1);
    const columns = Math.max(1, Math.round(image.width * scale));
    const rows = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = columns;
    canvas.height = rows;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, columns, rows);

    const { data } = context.getImageData(0, 0, columns, rows);
    let hasTransparentBackground = false;
    for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 128) {
            hasTransparentBackground = true;
            break;
        }
    }

    // Transparent artwork uses its silhouette. Opaque artwork uses dark pixels.
    const mask = [];
    for (let row = 0; row < rows; row++) {
        let line = "";
        for (let column = 0; column < columns; column++) {
            const i = (row * columns + column) * 4;
            const luminance = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
            const filled = data[i + 3] >= 128 &&
                (hasTransparentBackground || luminance < 128);
            line += filled ? "#" : ".";
        }
        mask.push(line);
    }
    return mask;
}

export function createMaskTargets(mask, width, height, preferredSpacing) {
    if (mask.length === 0 || width <= 0 || height <= 0) {
        return [];
    }

    const columns = Math.max(...mask.map((line) => line.length));
    const spacing = Math.min(
        preferredSpacing,
        width * 0.65 / Math.max(1, columns - 1),
        height * 0.60 / Math.max(1, mask.length - 1)
    );
    const startX = (width - (columns - 1) * spacing) / 2;
    const startY = (height - (mask.length - 1) * spacing) / 2;
    const targets = [];

    for (let row = 0; row < mask.length; row++) {
        for (let column = 0; column < mask[row].length; column++) {
            if (mask[row][column] === "#") {
                targets.push({
                    x: startX + column * spacing,
                    y: startY + row * spacing
                });
            }
        }
    }
    return targets;
}
