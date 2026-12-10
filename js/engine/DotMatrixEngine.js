export class DotMatrixEngine {

    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext("2d");

        // Grid settings
        this.spacing = 20;
        this.dotRadius = 1.2;
        this.dotColor = "#484848";

        // Canvas dimensions
        this.width = 0;
        this.height = 0;
    }

    resize() {
        const dpr = window.devicePixelRatio || 1;

        this.width = this.canvas.clientWidth;
        this.height = this.canvas.clientHeight;

        this.canvas.width = Math.round(this.width * dpr);
        this.canvas.height = Math.round(this.height * dpr);

        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    render() {
        this.ctx.clearRect(
            0,
            0,
            this.width,
            this.height
        );

        this.drawGrid();
    }

    drawGrid() {
        const columns = Math.floor(
            this.width / this.spacing
        );

        const rows = Math.floor(
            this.height / this.spacing
        );

        // Center the grid
        const offsetX =
            (this.width - (columns - 1) * this.spacing) / 2;

        const offsetY =
            (this.height - (rows - 1) * this.spacing) / 2;

        this.ctx.fillStyle = this.dotColor;
        this.ctx.beginPath();

        for (let row = 0; row < rows; row++) {

            for (let col = 0; col < columns; col++) {

                const x = offsetX + col * this.spacing;
                const y = offsetY + row * this.spacing;

                this.ctx.moveTo(x + this.dotRadius, y);

                this.ctx.arc(
                    x,
                    y,
                    this.dotRadius,
                    0,
                    Math.PI * 2
                );
            }
        }

        this.ctx.fill();
    }
}