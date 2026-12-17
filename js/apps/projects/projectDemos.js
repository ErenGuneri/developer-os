// Self-contained illustrations. Nothing is saved or sent to a game service.
function element(tag, text = "") {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
}

function example(title, prompt) {
    const root = element("div");
    root.className = "project-example";
    const controls = element("div");
    const output = element("output");
    output.setAttribute("aria-live", "polite");
    root.append(element("strong", title), element("p", prompt), controls, output);
    function button(label, click) {
        const el = element("button", label);
        el.type = "button";
        el.className = "ui-button";
        el.onclick = click;
        controls.append(el);
        return el;
    }
    function choices(labels, select) {
        const buttons = labels.map((label, index) => button(label, () => {
            buttons.forEach(el => el.setAttribute("aria-pressed", String(el === buttons[index])));
            select(index);
        }));
        buttons[0].click();
    }
    function slider(label, max, value, update) {
        const input = element("input");
        input.type = "range";
        input.setAttribute("aria-label", label);
        input.max = max;
        input.value = value;
        input.oninput = () => update(input.valueAsNumber);
        controls.append(input);
        input.oninput();
    }
    return { root, controls, output, button, choices, slider };
}

export function dialogue() {
    const demo = example("One line, five personalities",
        "You found the maintenance schedule. Tell Mark you’re here for a workstation inspection, then change his personality.");
    demo.choices(["By the book", "Helpful", "Suspicious", "Status sensitive", "Tired"], index => {
        demo.output.textContent = index === 0 || index === 2
            ? "Success · Mark asks which company sent you."
            : "Partial success · Mark questions the visit and asks who sent you.";
    });
    return demo.root;
}

export function latency() {
    const demo = example("A one-second ping window",
        "Change the simulated reply time. The browser checks for replies every 50 ms and marks unanswered requests as 999 ms.");
    demo.slider("Simulated reply time in milliseconds", 1300, 72, ms => {
        const measured = Math.max(50, Math.ceil(ms / 50) * 50);
        demo.output.textContent = "Reply at " + ms + " ms → " +
            (measured > 1000 ? "Timeout · 999 ms" : "Next poll at " + measured + " ms");
    });
    return demo.root;
}

export function chamber() {
    const demo = example("What stays in the chamber?",
        "Remove the magazine, then pull the trigger twice. Try inserting the magazine again.");
    let inserted, loaded, rounds;
    const magazine = demo.button("", () => {
        inserted = !inserted;
        show(inserted ? "Magazine inserted" : "Magazine removed");
    });
    function cycle() {
        loaded = inserted && rounds > 0;
        if (loaded) rounds--;
    }
    demo.button("Rack slide", () => { cycle(); show("Slide cycled"); });
    demo.button("Pull trigger", () => {
        if (!loaded) return show("Click");
        cycle();
        show("Fired");
    });
    function show(event) {
        magazine.textContent = inserted ? "Remove magazine" : "Insert magazine";
        demo.output.textContent = event + " · Chamber " + (loaded ? "loaded" : "empty") +
            " · " + rounds + " in magazine";
    }
    function reset() {
        inserted = loaded = true;
        rounds = 3;
        show("Ready");
    }
    demo.button("Reset", reset);
    reset();
    return demo.root;
}

function scene(demo) {
    const canvas = element("canvas");
    canvas.width = 600;
    canvas.height = 190;
    canvas.setAttribute("aria-hidden", "true");
    demo.controls.before(canvas);
    return canvas.getContext("2d");
}

export function parallax() {
    const demo = example("Parallax study", "Move the camera across an illustrative station scene. Watch the distance between the columns and the skyline.");
    const ctx = scene(demo);
    demo.slider("Horizontal camera position", 300, 100, x => {
        ctx.fillStyle = "#080808";
        ctx.fillRect(0, 0, 600, 190);
        ctx.fillStyle = "#bbb";
        for (let i = 0; i < 53; i++) ctx.fillRect(i * 19 % 600, i * 41 % 106, 2, 2);
        for (let i = 0; i < 19; i++) {
            const left = i * 43 - x * 0.2, y = 70 + (i * 47) % 55;
            ctx.fillStyle = "#343943";
            ctx.fillRect(left, y, 41, 100);
            ctx.fillStyle = "#99b9e5";
            for (let j = 0; j < 6; j++) ctx.fillRect(left + 8 + j % 3 * 10, y + 9 + Math.floor(j / 3) * 13, 5, 6);
        }
        ctx.fillStyle = "#1e5bae";
        for (let i = 0; i < 7; i++) ctx.fillRect(i * 160 - x, 0, 17, 160);
        ctx.fillRect(0, 0, 600, 14);
        ctx.fillRect(0, 151, 600, 39);
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 158, 600, 3);
        demo.output.textContent = "Columns " + x + " px · Skyline " + (x * 0.2).toFixed(1) + " px";
    });
    return demo.root;
}

export function pixels() {
    const demo = example("Pixel grid study", "Switch coordinate spaces, then slide the disc. This browser sketch illustrates the sampling rule.");
    const ctx = scene(demo);
    let local = false, x = 300;
    function draw() {
        ctx.fillStyle = "#080808";
        ctx.fillRect(0, 0, 600, 190);
        for (let i = 0; i < 600; i += 20) {
            for (let j = 0; j < 190; j += 20) {
                ctx.fillStyle = "#414141";
                ctx.fillRect(i, j, 2, 2);
                const left = i + (local ? x % 20 : 0);
                const u = left + 10 - x, v = j + 10 - 90;
                if (Math.hypot(u, v) > 78) continue;
                ctx.fillStyle = "hsl(214 100% " + (55 + (u - v) * 0.27) + "%)";
                ctx.fillRect(left, j, 19, 19);
            }
        }
        demo.output.textContent = (local ? "Grid follows the disc" : "Grid stays on screen") + " · x = " + x;
    }
    demo.choices(["Screen UV", "Object UV"], index => { local = index === 1; draw(); });
    demo.slider("Disc position", 420, 142, pos => { x = pos + 90; draw(); });
    return demo.root;
}

export function furniture() {
    const demo = example("Furniture design study", "Two sofas share a default finish. Give the second one a custom color, then change the default.");
    let dark = false, custom = false;
    function show() {
        const color = dark ? "Charcoal" : "Ivory";
        demo.output.textContent = "Sofa 01 · " + color + "   /   Sofa 02 · " + (custom ? "Blue" : color);
    }
    const override = demo.button("Customize sofa 02", () => {
        custom = !custom;
        override.textContent = custom ? "Restore sofa 02" : "Customize sofa 02";
        show();
    });
    demo.button("Switch default", () => { dark = !dark; show(); });
    show();
    return demo.root;
}
