export const creaturePresentation = Object.freeze({ count: 3000, radius: 0.9, projection: "perspective", distance: 3.5,
    fov: 42, zoom: 1.45, motionMode: "auto", speed: 0.3, brightness: 1,
    depthShading: true, sizeByDepth: true, depthSort: true, lighting: true, frontOnly: false });
export const creatureOrientation = Object.freeze([Math.PI / 180, 84 * Math.PI / 180, 0]);
export const creaturePresets = Object.freeze({
    lumiraptor: Object.freeze({ name: "Lumiraptor", url: new URL("../../assets/models/space-odyssey/Lumiraptor.glb", import.meta.url).href,
        clip: "LumiWalk", orientation: creatureOrientation, appearance: Object.freeze({ ...creaturePresentation,
            baseColor: "#2585ff", accentColor: "#ff9500", glowIntensity: 0.45, glowRadius: 5, opacity: 0.83 }),
        material: Object.freeze({ materialAccent: true, accentBrightness: 1.15, accentGlow: 1.65 }) }),
    skywhale: Object.freeze({ name: "Skywhale", url: new URL("../../assets/models/space-odyssey/Skywhale.glb", import.meta.url).href,
        clip: "rig.001|rig.001|rig.001Action", orientation: creatureOrientation, appearance: Object.freeze({ ...creaturePresentation,
            baseColor: "#b026ff", accentColor: "#b026ff", glowIntensity: 0.57, glowRadius: 6.5, opacity: 0.78 }),
        material: Object.freeze({ materialAccent: true, accentBrightness: 1, accentGlow: 1 }) })
});
