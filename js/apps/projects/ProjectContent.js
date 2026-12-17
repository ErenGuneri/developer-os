export function textElement(tag, value, className) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = value;
    return element;
}

function webUrl(value, base) {
    try {
        const url = new URL(value, base);
        return ["https:", "http:"].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

function externalLink({ label, url }, className) {
    const href = webUrl(url);
    if (!href) return null;
    const link = textElement("a", label, className);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
}

export function fillMetadata(list, project) {
    list.replaceChildren();
    const fields = [
        ["Category", project.category], ["Status", project.status], ["Role", project.role],
        ["Platform", project.platform], ["Engine", project.engine], ["Language", project.language],
        ["Development", project.duration], ["Release", project.release], ["Players", project.players],
        ["Technologies & skills", project.technologies?.join(", ")]
    ];
    for (const [label, value] of fields) {
        if (value) list.append(textElement("dt", label), textElement("dd", value));
    }
    list.hidden = !list.childElementCount;
}

export function fillActions(actions, project) {
    actions.replaceChildren();
    for (const entry of project.links ?? []) {
        const link = externalLink(entry, "ui-button");
        if (link) actions.append(link);
    }
    if (project.islandCode) {
        const group = document.createElement("div");
        group.className = "project-island";
        const input = document.createElement("input");
        input.setAttribute("aria-label", "Fortnite island code");
        input.readOnly = true;
        input.value = project.islandCode;
        input.size = project.islandCode.length;
        const copy = textElement("button", "Copy island code", "ui-button");
        copy.type = "button";
        const status = textElement("span", "");
        status.setAttribute("role", "status");
        copy.onclick = async () => {
            try {
                await navigator.clipboard.writeText(input.value);
                status.textContent = "Island code copied.";
            } catch {
                input.focus({ preventScroll: true });
                input.select();
                status.textContent = "Island code selected. Copy it to use in Fortnite.";
            }
        };
        group.append(input, copy, status);
        actions.append(group);
    }
    actions.hidden = !actions.childElementCount;
}

const videoResets = new WeakMap();

export function unloadProjectVideos(root) {
    for (const player of root.querySelectorAll(".project-video")) videoResets.get(player)?.();
}

function createTrailer(entry) {
    const fallback = externalLink({ label: "Watch on YouTube", url: entry.url });
    if (!fallback || !/^[\w-]{11}$/.test(entry.id)) return null;
    const figure = document.createElement("figure");
    figure.className = "project-trailer";
    const player = document.createElement("div");
    player.className = "project-video";
    const load = textElement("button", "Load trailer", "ui-button");
    load.type = "button";
    load.onclick = () => {
        const frame = document.createElement("iframe");
        frame.title = entry.title;
        frame.referrerPolicy = "strict-origin-when-cross-origin";
        frame.allowFullscreen = true;
        frame.src = `https://www.youtube-nocookie.com/embed/${entry.id}?autoplay=0`;
        player.replaceChildren(frame);
        fallback.focus({ preventScroll: true });
    };
    player.append(load);
    videoResets.set(player, () => {
        if (load.parentElement !== player) player.replaceChildren(load);
    });
    figure.append(player, fallback);
    return figure;
}

export function createMedia(entry) {
    if (entry.kind === "youtube") return createTrailer(entry);
    const src = entry.src && webUrl(entry.src, document.baseURI);
    if (!src || !["video", "image"].includes(entry.kind)) return null;
    const figure = document.createElement("figure");
    const asset = document.createElement(entry.kind === "video" ? "video" : "img");
    if (entry.kind === "video") {
        asset.controls = true;
        asset.preload = "none";
        const poster = entry.poster && webUrl(entry.poster, document.baseURI);
        if (poster) asset.poster = poster;
        asset.setAttribute("aria-label", entry.alt || entry.caption || "Project video");
    } else {
        asset.loading = "lazy";
        asset.alt = entry.alt ?? "";
    }
    asset.src = src;
    figure.append(asset);
    if (entry.caption) figure.append(textElement("figcaption", entry.caption));
    return figure;
}

export function fillOverview(target, project) {
    for (const paragraph of [].concat(project.overview ?? [])) target.append(textElement("p", paragraph));
    fillSections(target, project.updates);
}

export function fillSections(target, sections = []) {
    for (const { title, description, media } of sections) {
        const section = document.createElement("section");
        section.append(textElement("h4", title), textElement("p", description));
        fillGallery(section, media);
        target.append(section);
    }
}

export function fillGallery(target, media = []) {
    for (const entry of media) {
        const figure = createMedia(entry);
        if (figure) target.append(figure);
    }
}

export function fillCredits(target, project, showTitle = true) {
    const models = project.visual?.showcase?.models ?? [];
    const credits = [...(project.credits ?? []), ...models.flatMap(model => model.credits ?? [])];
    if (!credits.length) return;
    const block = document.createElement("section");
    block.className = "projects-credits";
    if (showTitle) block.append(textElement("h4", models.length ? "Model credits" : "Creature credits"));
    for (const credit of credits) {
        const paragraph = document.createElement("p");
        if (credit.title) paragraph.append(textElement("strong", credit.title), " · ");
        paragraph.append(credit.text);
        for (const entry of credit.links ?? []) {
            const link = externalLink(entry);
            if (link) paragraph.append(" · ", link);
        }
        block.append(paragraph);
    }
    target.append(block);
}

export function fillReading(target, project) {
    function section(title, populate) {
        const block = document.createElement("section");
        block.append(textElement("h3", title));
        populate(block);
        if (block.childElementCount > 1) target.append(block);
    }
    section("Overview", block => {
        if (project.description) block.append(textElement("p", project.description));
        const list = document.createElement("dl");
        list.className = "projects-metadata";
        fillMetadata(list, project);
        const actions = document.createElement("div");
        actions.className = "projects-actions";
        fillActions(actions, project);
        if (!list.hidden) block.append(list);
        if (!actions.hidden) block.append(actions);
        fillOverview(block, project);
    });
    if (project.demo) section("Try it", block => block.append(project.demo()));
    section("Development", block => fillSections(block, project.systems));
    section("Gallery", block => fillGallery(block, project.gallery));
    section("Credits", block => fillCredits(block, project, false));
}
