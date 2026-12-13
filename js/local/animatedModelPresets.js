export const creaturePresets = Object.freeze({
    lumiraptor: Object.freeze({ name: "Lumiraptor", url: new URL("../../assets/models/space-odyssey/Lumiraptor.glb", import.meta.url).href,
        clip: "LumiWalk", orientation: [0.08, -0.65, 0], appearance: Object.freeze({ zoom: 1.45, radius: 0.9, baseColor: "#2585ff", accentColor: "#ff9500", brightness: 1,
            glowIntensity: 0.22, glowRadius: 4, opacity: 0.83 }), material: Object.freeze({ materialAccent: true, accentBrightness: 1.15, accentGlow: 1.65 }) }),
    skywhale: Object.freeze({ name: "Skywhale", url: new URL("../../assets/models/space-odyssey/Skywhale.glb", import.meta.url).href,
        orientation: [0.08, -0.65, 0], appearance: Object.freeze({ zoom: 1.45, radius: 0.9, baseColor: "#b026ff", accentColor: "#b026ff", brightness: 1,
            glowIntensity: 0.3, glowRadius: 6, opacity: 0.78 }), material: Object.freeze({ materialAccent: true, accentBrightness: 1, accentGlow: 1 }) })
});
