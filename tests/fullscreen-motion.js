// Measure the actual controller in screen CSS pixels, then compare the previous
// timing and a linear-zoom candidate without changing global camera defaults.
export function runFullscreenMotionChecks({ check, fullscreen, manager, camera, engine, entry }) {
    const count = 240;
    const width = engine.width, height = engine.height;
    const g = entry.preview.geometry;
    const w = g.columns * g.spacing, h = g.rows * g.spacing;
    const fit = Math.min(width / w, height / h);
    const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    const model = (p, morph, zoom) => {
        const x = width / 2 + (g.x + w / 2 - width / 2) * p;
        const y = height / 2 + (g.y + h / 2 - height / 2) * p;
        return [((g.x - x) * zoom + width / 2) * (1 - morph),
            ((g.y - y) * zoom + height / 2) * (1 - morph),
            w * zoom * (1 - morph) + width * morph, h * zoom * (1 - morph) + height * morph];
    };
    const metrics = trace => {
        const velocity = trace.slice(1).map((r, i) => r.map((v, j) => (v - trace[i][j]) * count / (j % 2 ? height : width)));
        return { peakSpeed: Math.max(...velocity.map(v => Math.hypot(...v))),
            peakAcceleration: Math.max(...velocity.slice(1).map((v, i) => Math.hypot(...v.map((x, j) => (x - velocity[i][j]) * count)))) };
    };
    const reports = {};
    for (const direction of ["maximize", "restore"]) {
        manager.toggleMaximized(entry);
        const ease = fullscreen.timeline.easing;
        const trace = [], oldTrace = [], linearTrace = [], samples = [];
        let immediateMorph = false, sharedMorph = true, htmlAligned = true;
        for (let i = 0; i <= count; i++) {
            if (i) {
                const dt = fullscreen.settings.duration / count + (i === count ? 1e-10 : 0);
                camera.update(dt); engine.update(dt); manager.update(dt);
            }
            const t = i / count;
            const p = direction === "maximize" ? ease(t) : 1 - ease(t);
            const previous = direction === "maximize" ? smooth(t) : 1 - smooth(t);
            oldTrace.push(model(previous, smooth((previous - 0.35) / 0.65), fit ** previous));
            linearTrace.push(model(p, p, 1 + (fit - 1) * p));
            const r = fullscreen.entry ? fullscreen.frameRect : { x: g.x, y: g.y, width: w, height: h };
            trace.push([r.x, r.y, r.width, r.height]);
            if (i > 0 && i < count && Math.abs(width - w * camera.zoom) > 1e-5) {
                const morph = (r.width - w * camera.zoom) / (width - w * camera.zoom);
                sharedMorph &&= Math.abs(morph - p) < 1e-7;
                if (direction === "maximize" && t <= 0.1 && morph > 0) immediateMorph = true;
            }
            if (i % 24 === 0) {
                const actual = entry.preview.panel.getBoundingClientRect();
                htmlAligned &&= Math.abs(actual.left - r.x) < 0.05 && Math.abs(actual.width - r.width) < 0.05;
                samples.push({ time: +t.toFixed(2), progress: +p.toFixed(4), x: +r.x.toFixed(2), y: +r.y.toFixed(2),
                    width: +r.width.toFixed(2), height: +r.height.toFixed(2) });
            }
        }
        const current = metrics(trace), previous = metrics(oldTrace), linear = metrics(linearTrace);
        check(sharedMorph && (direction === "restore" || immediateMorph), `${direction} morph follows shared progress from first motion frame`);
        check(htmlAligned, `${direction} sampled HTML bounds match continuous screen-space presentation`);
        check(current.peakSpeed < previous.peakSpeed && current.peakAcceleration < previous.peakAcceleration,
            `${direction} screen-space motion removes previous delayed-phase speed and acceleration peaks`);
        check(current.peakAcceleration < linear.peakAcceleration,
            `${direction} logarithmic zoom has lower peak screen-space acceleration than linear zoom candidate`);
        reports[direction] = { normalizedTimeMetrics: { current, previous, linearCandidate: linear }, samples };
    }
    const report = document.createElement("pre"); report.id = "fullscreen-motion-report";
    report.textContent = JSON.stringify(reports); document.getElementById(report.id)?.remove(); document.body.append(report);
}
