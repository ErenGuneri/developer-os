import { mountExperience } from "../mountExperience.js";

await mountExperience(new URL("../../mobile-shell.html", import.meta.url), [
    new URL("../../css/application-ui.css", import.meta.url),
    new URL("../../css/mobile-playground.css", import.meta.url)
], "application-ui");
await import("./main.js");
