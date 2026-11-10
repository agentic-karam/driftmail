/**
 * Fixed-timestep driver for the client. Wall-clock time only decides HOW MANY ticks to run;
 * the ticks themselves are pure, so render rate never affects the result.
 */
export class FixedStepLoop {
  private acc = 0;
  readonly stepMs: number;
  constructor(hz: number, private readonly maxStepsPerFrame = 8) {
    this.stepMs = 1000 / hz;
  }
  /** Returns the number of ticks to run for this frame, and the interpolation alpha. */
  advance(frameMs: number): { steps: number; alpha: number } {
    this.acc += Math.min(frameMs, 250);
    let steps = 0;
    while (this.acc >= this.stepMs && steps < this.maxStepsPerFrame) {
      this.acc -= this.stepMs;
      steps++;
    }
    if (steps === this.maxStepsPerFrame) this.acc = 0; // drop backlog rather than spiral
    return { steps, alpha: this.acc / this.stepMs };
  }
  reset(): void {
    this.acc = 0;
  }
}
