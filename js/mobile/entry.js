import { mountExperience } from "../mountExperience.js";

// The standalone playground opts in by supplying its own Lab template.
const lab = document.querySelector("template[data-mobile-lab]")?.content;
const root = document.documentElement;
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let intro = new URLSearchParams(location.search).get("boot") !== "off" &&
    !motion.matches;
root.dataset.mobileBoot = intro ? "pending" : "loading";
const startup = new AbortController();
const bypass = () => {
    intro = false;
    root.dataset.mobileBoot = "loading";
};
const skipPending = event => {
    if (!intro || (event.type === "keydown" && event.key !== "Escape")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    bypass();
};
for (const type of ["click", "keydown"]) {
    document.addEventListener(type, skipPending, { capture: true, signal: startup.signal });
}
motion.addEventListener("change", event => { if (event.matches) bypass(); }, { signal: startup.signal });
try {
    // Wait for both so a late shell response cannot replace the error message.
    const [engine, shell] = await Promise.allSettled([
        import("./main.js"),
        mountExperience(new URL("../../mobile-shell.html", import.meta.url), [
            new URL("../../css/application-ui.css", import.meta.url),
            new URL("../../css/mobile-playground.css", import.meta.url)
        ], "application-ui")
    ]);
    if (shell.status === "rejected") throw shell.reason;
    if (engine.status === "rejected") throw engine.reason;
    if (lab) {
        document.querySelector("header").append(lab.querySelector("#toggle"));
        document.body.append(lab);
    }
    const network = engine.value.mountNetwork();
    if (lab) network.enableLab();
    if (!intro || !network.startBoot()) {
        network.render();
        root.removeAttribute("data-mobile-boot");
    }
    document.querySelector("main").inert = false;
} catch (error) {
    root.removeAttribute("data-mobile-boot");
    document.body.style.color = "#eee";
    document.body.textContent = "Developer OS could not start. Please reload.";
    throw error;
} finally {
    startup.abort();
}
