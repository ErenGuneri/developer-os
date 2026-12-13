export function framePercentiles(samples) {
    const ordered = Array.from(samples).sort((a, b) => a - b);
    if (!ordered.length) return { median: 0, p95: 0 };
    return { median: ordered[Math.floor(ordered.length / 2)], p95: ordered[Math.ceil(ordered.length * 0.95) - 1] };
}

export class PointCloudFrameStats {
    samples = new Float64Array(120);
    reset() {
        this.last = this.index = this.count = this.total = this.reported = 0;
        this.summary = null;
    }
    constructor() { this.reset(); }
    record(time) {
        if (!this.last || time - this.last > 300) this.reset();
        if (this.last) {
            const delta = time - this.last;
            if (this.count === this.samples.length) this.total -= this.samples[this.index];
            else this.count++;
            this.samples[this.index] = delta;
            this.total += delta;
            this.index = (this.index + 1) % this.samples.length;
            if (this.count >= 3 && time - this.reported >= 250) {
                this.summary = { ...framePercentiles(this.samples.subarray(0, this.count)), mean: this.total / this.count };
                this.reported = time;
            }
        }
        this.last = time;
    }
}
