// Empty fields indicate that publication details have yet to be supplied.
// gallery: { kind: "image" | "video", src, alt?, caption?, poster? }
// systems: { title, description, media?: gallery[] }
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

export const projects = Object.freeze([
    { id: "space-odyssey", title: "Space Odyssey", symbol: "orbit",
        credits: Object.freeze([
            { text: "Lumiraptor — original model by Eren Güneri." },
            { text: "Skywhale is based on “whale 3d model” by JUDE_ARTZZ_STUDIO. Adapted as a textureless animated GLB supplied by Eren Güneri and presented as a neon-purple animated point cloud with glow and Orbit transitions.",
                links: [{label:"Original model",url:"https://sketchfab.com/3d-models/whale-3d-model-e2353562fcfb42948941287f475c3afe"},
                    {label:"CC BY 4.0",url:"https://creativecommons.org/licenses/by/4.0/"}] }
        ]),
        visual: Object.freeze({ artwork2D: "lumiraptor", pointCloud: null, settings: null, showcase: "creatures" }) },
    { id: "two-man-job", title: "Two Man Job", symbol: "pair" },
    { id: "hang-out", title: "HANG OUT", symbol: "lattice" }
].map(project => Object.freeze({ ...provisional, ...project })));
