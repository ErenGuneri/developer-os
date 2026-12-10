import { DotMatrixEngine }
    from "./engine/DotMatrixEngine.js";

const canvas = document.getElementById("dot-matrix");

const engine = new DotMatrixEngine(canvas);

function resize() {
    engine.resize();
    engine.render();
}

window.addEventListener("resize", resize);

// Initial render
resize();