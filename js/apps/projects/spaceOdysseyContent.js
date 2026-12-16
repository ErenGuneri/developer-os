const trailer = {
    kind: "youtube",
    id: "ivHwzI4v8hA",
    url: "https://www.youtube.com/watch?v=ivHwzI4v8hA",
    title: "Space Odyssey trailer"
};

export const spaceOdysseyContent = {
    description: "A sci-fi tycoon experience for up to four players, where players mine resources, automate production, expand their base and explore an alien planet.",
    category: "Sci-Fi Tycoon",
    status: "Released",
    role: "Solo Developer",
    platform: "Fortnite",
    engine: "Unreal Editor for Fortnite (UEFN)",
    language: "Verse",
    duration: "Approximately 5 months",
    release: "May 2025",
    players: "1–4",
    islandCode: "8565-4159-3688",
    technologies: ["UEFN", "Verse", "Blender", "Gameplay Programming", "Game Design", "3D Modeling", "Sound Design"],
    overview: [
        "I developed Space Odyssey over five months as a solo project using UEFN and Verse. I wanted to combine the progression of a tycoon game with the atmosphere of exploring an unfamiliar planet.",
        "Players start by gathering resources, then expand their base, automate production and unlock new technologies.",
        "I worked across gameplay programming, game design, 3D modeling, sound design and publishing."
    ],
    updates: [{
        title: "Arrival Update",
        description: "I introduced the Lumiraptor and Skywhales in the Arrival Update, bringing alien wildlife to the planet."
    }],
    systems: [
        { title: "Lumiraptor AI", description: "I built the Lumiraptor’s AI in Verse, including its roaming and sleeping states. I programmed it to navigate the terrain and to detect, chase and attack targets. I also worked on its modeling, texturing and sound design." },
        { title: "Diegetic HUD", description: "I built a floating interface that follows the player and shows health, oxygen, jetpack fuel and currency in the game world." },
        { title: "Resource Automation", description: "I built automated mining and refining systems so players can increase resource production, invest in upgrades and grow their base economy." },
        { title: "Persistent Player Progression", description: "I implemented persistent player data so players can keep their progress between sessions." },
        { title: "Progression and Unlockables", description: "I connected resource requirements, purchases and upgrades so players can unlock new gameplay features as they expand their base." }
    ],
    links: [
        { label: "Play on Fortnite", url: "https://www.fortnite.com/@selfishthunder3/8565-4159-3688" },
        { label: "Watch Trailer", url: trailer.url }
    ],
    gallery: [trailer],
    credits: [
        { title: "Lumiraptor", text: "Original model by me." },
        {
            title: "Skywhale",
            text: "Based on ‘whale 3d model’ by JUDE_ARTZZ_STUDIO, licensed under CC BY 4.0. I supplied the textureless animated GLB used for this point-cloud presentation. The adapted model appears as a neon-purple point cloud with glow and Orbit transitions.",
            links: [
                { label: "Original model", url: "https://sketchfab.com/3d-models/whale-3d-model-e2353562fcfb42948941287f475c3afe" },
                { label: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" }
            ]
        }
    ]
};
