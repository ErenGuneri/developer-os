import { mountExperience } from "./mountExperience.js";

const mobile = matchMedia("(pointer: coarse) and (max-width: 1024px), (max-width: 600px)").matches;

try {
    if (mobile) {
        document.querySelector('meta[name="viewport"]').content += ", viewport-fit=cover";
        await import("./mobile/entry.js");
    } else {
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
    }
} catch (error) {
    document.documentElement.removeAttribute("data-boot");
    document.body.textContent = "Developer OS could not start. Please reload.";
    throw error;
}
