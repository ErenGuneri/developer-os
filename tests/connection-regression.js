import { ConnectionLines, createConnectionRoute, connectionStyles } from "../js/desktop/ConnectionLines.js";
import { DotMatrixEngine } from "../js/engine/DotMatrixEngine.js";
import { sampleConnection } from "../js/desktop/ConnectionParticles.js";
import { VirtualCamera } from "../js/engine/VirtualCamera.js";

export function runConnectionChecks(check) {
    for (const style of connectionStyles) {
        for (const [dx, dy] of [[400, 90], [50, 400], [200, -130], [0, 0]]) {
            const route = createConnectionRoute(0, 0, dx, dy, style);
            check(route.points.at(-1).x === dx && route.points.at(-1).y === dy && Number.isFinite(route.length), `${style} endpoint ${dx},${dy}`);
            check(route.points.slice(1).every((p, i) => {
                const x = Math.abs(p.x - route.points[i].x);
                const y = Math.abs(p.y - route.points[i].y);
                return x === 0 || y === 0 || (style === "diagonal" && Math.abs(x - y) < 1e-8);
            }), `${style} segment angles ${dx},${dy}`);
        }
    }
    const fixture = document.createElement("div");
    fixture.innerHTML = '<canvas style="position:fixed;inset:0;width:1200px;height:800px;pointer-events:none"></canvas><div style="position:fixed;left:20px;top:20px;width:250px;height:80px;overflow:auto"><button style="position:relative;width:240px;height:54px">Test<span style="position:absolute;right:6px;top:50%;width:1px;height:1px"></span></button><div style="height:300px"></div></div><canvas style="position:fixed;inset:0;pointer-events:none"></canvas>';
    document.body.append(fixture);
    const [grid, canvas] = fixture.querySelectorAll("canvas");
    const launcher = fixture.querySelector("div");
    const button = fixture.querySelector("button");
    const anchor = fixture.querySelector("span");
    const engine = new DotMatrixEngine(grid);
    engine.resize();
    const preview = { isOpen: false, opacity: 0, geometry: { x: 400, y: 100, rows: 20, columns: 40, spacing: 10 } };
    const windowEntry = { preview, launcher: button, brightness: 158 };
    const manager = { activeWindow: null };
    const connections = new ConnectionLines(canvas, engine, launcher, manager);
    check(connections.settings.style === "straight" && connections.settings.renderMode === "solid", "defaults are Straight routing and Solid drawing");
    // Deterministic lifecycle checks independent of the machine's preference.
    connections.motion = { matches: false };
    const entry = connections.register(windowEntry, anchor);
    const step = (dt = 1 / 60) => { connections.update(dt); connections.render(); };
    try {
        step();
        check(entry.progress === 0, "closed app has no connection");
        preview.isOpen = true;
        step();
        check(entry.progress > 0 && entry.progress < 1, "connection reveal starts during materialization");
        const anchorRect = anchor.getBoundingClientRect();
        check(entry.route.points[0].x === anchorRect.left + anchorRect.width / 2 && entry.x === 400 && entry.y === 200, "endpoints align with anchor and window model");
        const cached = entry.route;
        let reads = 0;
        const measure = anchor.getBoundingClientRect.bind(anchor);
        anchor.getBoundingClientRect = () => { reads++; return measure(); };
        for (let i = 0; i < 10; i++) step();
        check(entry.route === cached && reads === 0, "unchanged geometry skips routing and DOM measurements");
        check(entry.progress <= connections.settings.initialReveal, "reveal waits for panel materialization");
        preview.opacity = 1;
        step(1);
        check(entry.progress === 1, "materialized window completes reveal");
        check(!engine.shapes.has(entry.id)&&!entry.particlesActive, "default Solid line opens without allocating connection particles");
        const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        check(pixels.some((value, i) => i % 4 === 3 && value > 0), "connection canvas renders pixels");
        manager.activeWindow = windowEntry;
        windowEntry.brightness = 195;
        step();
        const middleBrightness = entry.brightness;
        windowEntry.brightness = 232;
        step();
        check(middleBrightness > 130 && middleBrightness < entry.brightness, "brightness follows WindowManager focus interpolation");
        preview.geometry.x += 60;
        preview.geometry.y += 40;
        step();
        check(entry.x === 460 && entry.y === 240 && entry.progress === 1, "drag keeps connection attached without replay");
        preview.geometry.rows += 10;
        step();
        check(entry.y === 290, "resize updates perimeter midpoint");
        for (const style of connectionStyles) {
            connections.setStyle(style);
            step();
            check(entry.route.points.at(-1).x === 460 && entry.progress === 1, `${style} live routing preserves lifecycle`);
        }
        preview.isOpen = false;
        step(0.05);
        const retract = entry.progress;
        check(retract > 0 && retract < 1, "close or minimize retracts toward launcher");
        preview.isOpen = true;
        preview.opacity = 0;
        step(0.01);
        check(entry.progress >= retract && entry.progress < 1, "interrupted close reverses without resetting progress");
        preview.isOpen = false;
        step(1);
        check(entry.progress === 0 && !canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v), "completed retraction clears layer");
        preview.isOpen = true;
        preview.opacity = 1;
        step(0.02);
        check(entry.progress > 0 && entry.progress < 1, "restore starts a fresh reveal");
        launcher.scrollTop = 100;
        launcher.dispatchEvent(new Event("scroll"));
        step();
        check(!entry.visible && entry.progress === 0, "scrolled-out launcher hides connection");
        launcher.scrollTop = 0;
        launcher.dispatchEvent(new Event("scroll"));
        step(1);
        check(entry.visible && entry.progress === 1, "scrolling launcher back restores connection");
        engine.width = 600;
        step();
        check(entry.progress === 0 && canvas.width === Math.round(600 * devicePixelRatio), "narrow viewport hides lines and resizes backing store");
        engine.width = 1200;
        step(1);
        check(entry.progress === 1 && canvas.width === Math.round(1200 * devicePixelRatio), "wide viewport restores DPR-scaled connections");
        connections.motion.matches = true;
        preview.isOpen = false;
        step(0);
        check(entry.progress === 0, "reduced motion closes immediately");
        preview.isOpen = true;
        preview.opacity = 0;
        step(0);
        check(entry.progress === 1 && entry.brightness === connections.settings.activeBrightness, "reduced motion opens and focuses immediately");
        check(engine.particleOwners.size === 0, "connection rendering never recruits shared particles");
        engine.camera = new VirtualCamera({ width: 1200, height: 800 });
        engine.camera.animateTo({ x: 500, y: 350, zoom: 2 }, { duration: 0 });
        step();
        const attachedOrigin = engine.camera.worldToScreen(entry.route.points[0].x, entry.route.points[0].y);
        check(Math.abs(attachedOrigin.x - anchorRect.left - anchorRect.width / 2) < 1e-6 && entry.x === 460,
            "camera connections convert pinned launcher origin to world while retaining window endpoint");
        check(Math.abs(connections.ctx.getTransform().a - devicePixelRatio * 2) < 1e-6,
            "direct connection canvas applies camera transform exactly once");
        engine.camera = null;
        step();
        const route = createConnectionRoute(0, 0, 300, 100, "diagonal");
        const samples = sampleConnection(route, 20);
        check(samples.length === 20 && new Set(samples.map(p => `${p.x},${p.y}`)).size === 20 && samples[0].x > 0 && samples.at(-1).x < 300, "arc sampling excludes anchors and duplicate junctions");
        connections.setRenderMode("particle");
        step();
        let group = engine.shapes.get(entry.id);
        check(group?.active && group.members.length > 0, "Particle recruits real shared dots");
        const members = group.members.slice();
        const positions = members.map(p => [p.x, p.y, p.velocityX, p.velocityY]);
        preview.geometry.y += 0.5;
        step();
        group = engine.shapes.get(entry.id);
        check(group.members.every((p, i) => p === members[i] && p.x === positions[i][0] && p.velocityX === positions[i][2]), "small drag preserves membership motion and hysteresis");
        check(!group.realTimeRecruitment && !group.recruitment, "connection never uses continuous recruitment");
        connections.setRenderMode("hybrid"); step();
        check(engine.shapes.get(entry.id).members[0] === members[0] && entry.particlesActive, "Hybrid preserves Particle ownership");
        manager.beforeWindowGeometry();
        check(!engine.shapes.has(entry.id) && members.every(p => !engine.particleOwners.has(p)), "functional window request preempts decorative reservations");
        step();
        connections.setRenderMode("solid"); step();
        for (let i = 0; i < 240; i++) engine.update(1 / 60);
        check(!engine.shapes.has(entry.id), "switching to Solid releases all ownership after settling");
        connections.setRenderMode("particle"); step();
        preview.isOpen = false; step();
        for (let i = 0; i < 240; i++) engine.update(1 / 60);
        check(!engine.shapes.has(entry.id), "close releases particle connection without leaks");
        preview.isOpen = true;
        connections.settings.decorativeFraction = 0;
        step();
        check(!entry.particlesActive, "exhausted decorative budget falls back to Solid");
        connections.settings.decorativeFraction = 0.12;
        const benchmark = {};
        for (const mode of ["solid", "particle", "hybrid"]) {
            connections.setRenderMode(mode);
            const times = [];
            for (let i = 0; i < 420; i++) {
                preview.geometry.x = 450 + Math.sin(i / 40) * 100;
                preview.geometry.y = 160 + Math.cos(i / 50) * 70;
                const start = performance.now();
                engine.update(1 / 60); connections.update(1 / 60); connections.render(); engine.render(manager.shapeLayers);
                if (i >= 60) times.push(performance.now() - start);
            }
            times.sort((a, b) => a - b);
            benchmark[mode] = { median: times[180], p95: times[342] };
            connections.setRenderMode("solid"); step();
            for (let i = 0; i < 240; i++) engine.update(1 / 60);
        }
        document.getElementById("benchmark")?.remove();
        const report = document.createElement("pre"); report.id = "benchmark";
        report.textContent = JSON.stringify(benchmark); document.body.append(report);
    } finally {
        connections.destroy();
        fixture.remove();
    }
}
