export const creaturePresets = Object.freeze({
    lumiraptor: Object.freeze({ name: "Lumiraptor", url: new URL("../../assets/models/space-odyssey/Lumiraptor.glb", import.meta.url).href,
        clip: "LumiWalk", orientation: [0.08, -0.65, 0], appearance: Object.freeze({ zoom: 1.45, radius: 0.9, glowIntensity: 0.16, glowRadius: 4, opacity: 0.83 }) }),
    skywhale: Object.freeze({ name: "Skywhale", url: new URL("../../assets/models/space-odyssey/Skywhale.glb", import.meta.url).href,
        orientation: [0.08, -0.65, 0], appearance: Object.freeze({ zoom: 1.45, radius: 0.9, glowIntensity: 0.24, glowRadius: 6, opacity: 0.78 }) })
});
