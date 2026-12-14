import { mountExperience } from "../mountExperience.js";

// The standalone playground opts in by supplying its own Lab template.
const lab = document.querySelector("template[data-mobile-lab]")?.content;
await mountExperience(new URL("../../mobile-shell.html", import.meta.url), [
    new URL("../../css/application-ui.css", import.meta.url),
    new URL("../../css/mobile-playground.css", import.meta.url)
], "application-ui");
const { network } = await import("./main.js");
if (lab) {
    document.querySelector("header").append(lab.querySelector("#toggle"));
    document.body.append(lab);
    network.enableLab();
}
