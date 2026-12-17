// Empty fields indicate that publication details have yet to be supplied.
// gallery: { kind: "image" | "video", src, alt?, caption?, poster? }
// systems: { title, description, media?: gallery[], code?: { language, source } }
// links: { label, url } with an absolute HTTP(S) URL.
const provisional = {
    description: "Project summary pending.",
    category: null,
    status: null,
    role: null,
    technologies: Object.freeze([]),
    overview: null,
    systems: Object.freeze([]),
    gallery: Object.freeze([]),
    links: Object.freeze([]),
    credits: Object.freeze([]),
    visual: Object.freeze({ artwork2D: null, pointCloud: null, settings: null })
};

export function hasStaticShowcase(project) {
    return project.visual?.showcase?.type === "static" && Boolean(project.visual.showcase.models?.length);
}

export const projects = Object.freeze([
    { id: "space-odyssey", title: "Space Odyssey", symbol: "orbit",
        readContent: () => import("./spaceOdysseyContent.js").then(module => module.spaceOdysseyContent),
        visual: Object.freeze({ artwork2D: "lumiraptor", pointCloud: null, settings: null, showcase: "creatures" }) },
    { id: "two-man-job", title: "Two Man Job", symbol: "pair",
        visual: Object.freeze({
            ...provisional.visual,
            showcase: {
                type: "static",
                adaptiveFullscreenDensity: true,
                orientation: [0.48, 0.12, 0],
                zoom: 1.43,
                rotationSpeed: 0.35,
                appearance: { baseColor: "#2585ff", accentColor: "#2585ff", brightness: 1.25 },
                models: [
                    { id: "hacker", asset: "./assets/models/two-man-job/hacker.dopc", count: 4800,
                        mobileWebGL: { count: 7000, weightedFrom: 8000 } },
                    { id: "infiltrator", asset: "./assets/models/two-man-job/infiltrator.dopc", count: 3600,
                        mobileWebGL: { count: 6000 } }
                ]
            }
        }) },
    { id: "hang-out", title: "HANG OUT", symbol: "lattice" },
    { id: "project-holocene", title: "Project Holocene", symbol: "server" },
    { id: "project-vr", title: "VR Zombie Shooter", symbol: "headset" },
    { id: "damnation-station", title: "Damnation Station", symbol: "train" },
    { id: "shader-studies", title: "Shader Studies", symbol: "wave" }
].map(project => Object.freeze({
    ...provisional,
    readContent: () => import("./portfolioContent.js").then(module => module.portfolio[project.id]),
    ...project
})));
