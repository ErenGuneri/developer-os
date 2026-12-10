const windowTemplate = document.createElement("template");
windowTemplate.innerHTML = `
    <div class="window-stack">
        <canvas class="window-border" aria-hidden="true" width="0" height="0" hidden></canvas>
        <section class="window-preview" tabindex="-1" hidden inert>
            <header class="window-titlebar">
                <h2></h2>
                <button type="button" data-window-action="minimize"></button>
                <button type="button" data-window-action="maximize"></button>
                <button type="button" data-window-action="close"></button>
            </header>
            <div class="window-resize-handle" aria-hidden="true"></div>
        </section>
    </div>`;

export function createWindowElement(container, { id, title, content }) {
    const wrapper = windowTemplate.content.firstElementChild.cloneNode(true);
    const panel = wrapper.querySelector(".window-preview");
    const heading = panel.querySelector("h2");
    panel.id = id;
    heading.id = `${id}-title`;
    heading.textContent = title;
    panel.setAttribute("aria-labelledby", heading.id);
    for (const button of panel.querySelectorAll("[data-window-action]")) {
        const action = button.dataset.windowAction;
        const label = `${action[0].toUpperCase()}${action.slice(1)} ${title}`;
        button.setAttribute("aria-label", label);
        button.title = label;
    }
    if (content) {
        panel.insertBefore(content, panel.querySelector(".window-resize-handle"));
    }
    container.append(wrapper);
    return panel;
}
