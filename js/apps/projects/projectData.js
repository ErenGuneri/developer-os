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
    { id: "two-man-job", title: "Two Man Job", symbol: "pair" },
    { id: "hang-out", title: "HANG OUT", symbol: "lattice" }
].map(project => Object.freeze({ ...provisional, ...project })));
