import { bindComponentDemo, createComponentDemo } from "./componentDemo.js";

export const uiPreviewApplication = {
    id: "ui-preview",
    title: "UI Playground",
    width: 680,
    height: 460,
    icon: new URL("../../assets/icons/settings.svg", import.meta.url).href,
    createContent() {
        const content = document.createElement("div");
        content.className = "application-ui ui-scroll ui-window";
        const demo = createComponentDemo("window-preview");
        content.append(demo);
        return content;
    }
};

export function prepareWindowPreview() {
    for (const filename of ["application-ui.css", "ui-playground.css"]) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = new URL(`../../css/${filename}`, import.meta.url).href;
        document.head.append(link);
    }
}

export function enableWindowPreview(panel) {
    bindComponentDemo(panel.querySelector(".ui-demo"));
}
