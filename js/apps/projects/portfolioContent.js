// Project summaries and interactive examples are fetched only on opening a detail.
import { dialogue, latency, chamber, parallax, pixels, furniture } from "./projectDemos.js";

export const portfolio = {
    "two-man-job": {
        description: "One player talks their way past a guard. The other searches for the detail that makes their story believable.",
        category: "Co-op infiltration", status: "Prototype", role: "Solo developer",
        engine: "Unity · C#", players: "2", technologies: ["Netcode for GameObjects", "Cinemachine"],
        overview: [
            "I split the job between a Hacker in a van and an Infiltrator inside the building. The Hacker can uncover a scheduled inspection while the Infiltrator is already talking to the receptionist.",
            "That discovery unlocks a new line in the conversation. Whether it works depends on who’s asking the questions."
        ],
        systems: [
            { title: "A conversation that changes mid-sentence", description: "The dialogue runner listens for new intel and rebuilds the available responses without restarting the conversation. Each response can branch by personality. The timer accounts for line length, choice count and suspicion." },
            { title: "Recognition at 15 Hz", description: "A sphere cast identifies the NPC under the reticle. The recognition system can run at 15 updates per second while the interface smooths the movement of the tracking box." },
            { title: "Two players, one pickup", description: "The server looks up the requested object, checks distance and finds a free slot in an eight-slot inventory. Once the pickup succeeds, it removes the world object. A second request for that object then fails the lookup." },
            { title: "Testing dialogue paths", description: "I used AI assistance during development. The Unity Editor dialogue simulator was entirely AI-generated. It tests combinations of personality and intel and reports the shortest paths to access." }
        ],
        demo: dialogue
    },
    "project-holocene": {
        description: "A multiplayer survival prototype where the first decision is which server to join.",
        category: "Survival · PvPvE", status: "Prototype", engine: "Unreal Engine · C++",
        technologies: ["AWS GameLift", "UDP", "UMG"],
        overview: [
            "For Project Holocene, I focused on the path from starting a dedicated server to joining it from the game menu.",
            "The browser puts server capacity and measured ping side by side. Double-clicking an entry starts the connection through Unreal’s ClientTravel."
        ],
        systems: [
            { title: "A dedicated server build", description: "A separate server target loads the GameLift integration. When the process reports that it’s ready, the session manager requests a game session. It schedules a retry if the request fails or the response can’t be parsed." },
            { title: "Measuring the round trip", description: "The browser requests the fleet list over HTTP, then sends a UDP ping to each server. A responder sends a reply back. The browser matches the address and port to the right row and calculates elapsed time in milliseconds." },
            { title: "Walking, jogging and sprinting", description: "The local character applies a gait change immediately and sends it to the server. Replication carries the gait to other clients, where the movement component updates its speed." }
        ],
        demo: latency
    },
    "project-vr": {
        description: "A VR wave shooter where removing a magazine leaves the chambered round in place.",
        category: "VR shooter", status: "Team project", role: "Weapon mechanics & XR interactions",
        engine: "Unity · C#", technologies: ["XR Interaction Toolkit", "OpenXR"],
        overview: [
            "I worked on how the player handles weapons in VR. A magazine has its own round count, and the weapon tracks the chamber separately.",
            "The simplest test is to load a round, remove the magazine and pull the trigger twice. The first pull fires. The second produces an empty click."
        ],
        systems: [
            { title: "Physical input, discrete events", description: "XR socket events update the magazine reference. Moving the slide across a distance threshold triggers one event. It has to move back past the threshold before it can trigger again." },
            { title: "A second point of contact", description: "The direction between the hands guides the weapon’s orientation. The M4 uses a different recoil response while the second hand is gripping it." },
            { title: "Chain reactions", description: "A hit starts a delayed explosion. Nearby barrels can trigger in turn, with a guard against scheduling the same explosion twice." }
        ],
        demo: chamber
    },
    "damnation-station": {
        description: "A short, side-scrolling puzzle adventure told through character movement, dialogue and cinematic transitions.",
        category: "2D narrative puzzle", status: "Student team project", role: "Animation & cinematics",
        engine: "Unity", technologies: ["2D animation", "Inverse kinematics", "Cinemachine"],
        overview: [
            "Damnation Station was my first team game. I worked on character animation and cinematics, from Ryan waking up to the transition into the final scene."
        ],
        systems: [
            { title: "Waking Ryan up", description: "The wake-up clip animates bones and both arm targets. Ryan’s Animator connects sleep and waking to idle and walking, with movement speed driving the transition into the walk cycle." },
            { title: "Staging the crash", description: "The car clip combines changes in position, scale and opacity over eight seconds. A separate scene gives the sequence its own timing before the ending." },
            { title: "Depth in a flat scene", description: "The team’s parallax system sends horizontal camera movement to the background layers. Each layer applies its own fraction of that movement." }
        ],
        demo: parallax
    },
    "shader-studies": {
        description: "Experiments in how a material changes when it samples the screen or the surface of an object.",
        category: "Technical art", status: "Studies", engine: "Unreal Engine",
        technologies: ["Material Editor", "Post-processing", "UV mapping"],
        overview: [
            "I compared pixelation on an object’s UVs with pixelation in a post-process material. Moving the object makes the difference easier to see."
        ],
        systems: [
            { title: "Where does the grid live?", description: "With screen coordinates, the sampling grid stays fixed to the viewport as an object moves through it. With mesh UVs, the pattern travels with the surface." },
            { title: "Distortion and masking", description: "The project also includes wave distortion studies and a stencil mask function. The browser example isolates the coordinate choice with a simple moving shape." }
        ],
        demo: pixels
    },
    "hang-out": {
        description: "No quests. No missions. Just hanging out.",
        status: "Concept", category: "Multiplayer social space",
        overview: [
            "I want a player’s home to be the starting point for an evening with friends. Someone can deal cards while another friend redecorates or picks a movie."
        ],
        systems: [
            { title: "A home that remembers", description: "One design question is what should survive between visits. A sofa’s placement and chosen color belong to the home. The people sitting on it belong to the current session." },
            { title: "Shared furniture definitions", description: "The proposed system gives each furniture type a shared definition. Each placed copy has its own identity and can override the default finish. The demo explores what happens when that default changes." }
        ],
        demo: furniture
    }
};
