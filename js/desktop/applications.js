import { createProjectsApplication, updateProjectsApplication } from "../apps/projects/ProjectsApplication.js";

function createPlaceholder() {
    const content = document.createElement("div");
    content.className = "application-placeholder";
    const message = document.createElement("p");
    message.textContent = "Application placeholder";
    content.append(message);
    return content;
}

export const applications = [
    {
        id: "projects", title: "Projects", width: 800, height: 512, exactOpeningHeight: true,
        createContent: createProjectsApplication, updateContent: updateProjectsApplication
    },
    { id: "about", title: "About Me", width: 470, height: 330 },
    { id: "resume", title: "Resume", width: 520, height: 460 },
    { id: "terminal", title: "Terminal", width: 580, height: 350 },
    { id: "contact", title: "Contact", width: 440, height: 300 },
    { id: "media-player", title: "Media Player", width: 540, height: 350 },
    { id: "certificates", title: "Certificates", width: 560, height: 380 },
    { id: "settings", title: "Settings", width: 480, height: 360 },
    { id: "recycle-bin", title: "Recycle Bin", width: 510, height: 340 }
].map((app) => ({
    ...app,
    icon: new URL(`../../assets/icons/${app.id}.svg`, import.meta.url).href,
    createContent: app.createContent ?? createPlaceholder
}));
