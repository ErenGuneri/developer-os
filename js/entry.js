import { mountExperience } from "./mountExperience.js";

if (new URLSearchParams(location.search).get("boot") !== "off" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.documentElement.dataset.boot = "pending";
}
await mountExperience(new URL("../desktop-shell.html", import.meta.url), [
    new URL("../css/style.css", import.meta.url),
    new URL("../css/desktop.css", import.meta.url),
    new URL("../css/application-ui.css", import.meta.url),
    new URL("../css/projects.css", import.meta.url)
]);
await import("./main.js");
