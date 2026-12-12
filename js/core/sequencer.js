// Runs the show: one stage at a time, each for its duration from config.json.
// States: "idle" (before Start), "running", "finished" (after the last stage ends).
export class Sequencer {
  constructor(stages, durations, onChange, fader = null) {
    this.stages = stages;        // [{ enter, exit, preview, update, refresh }]
    this.durations = durations;  // seconds per stage
    this.onChange = onChange;    // called whenever index/state changes
    this.fader = fader;          // optional: fades to black while the stage changes
    this.index = 0;
    this.state = 'idle';
    this.elapsed = 0;
    this.shown = 0;              // the stage currently visible (changes mid-fade)
    this.stages[0].preview();
  }

  get remaining() {
    return Math.max(0, this.durations[this.index] - this.elapsed);
  }

  go(i) {
    i = Math.max(0, Math.min(this.stages.length - 1, i));
    this.index = i;
    this.elapsed = 0;
    this.state = 'running';
    this.onChange(this);
    // Swap the visible stage; with a fader this happens while the view is dark.
    // If buttons are pressed quickly, only the latest stage is shown.
    const swap = () => {
      this.stages[this.shown].exit();
      this.shown = this.index;
      this.stages[this.shown].enter();
    };
    if (this.fader) this.fader.run(swap, 'stage'); else swap();
  }

  start() { this.go(0); }
  restart() { this.go(0); }
  next() {
    if (this.state === 'idle') return this.start();
    if (this.index < this.stages.length - 1) this.go(this.index + 1);
    else this.finish();
  }
  previous() { this.go(this.state === 'idle' ? 0 : this.index - 1); }

  finish() {
    this.state = 'finished';
    this.elapsed = this.durations[this.index];
    this.onChange(this);
  }

  update(dt) {
    for (const s of this.stages) s.update(dt);
    if (this.state !== 'running') return;
    this.elapsed += dt;
    if (this.elapsed >= this.durations[this.index]) this.next();
  }
}
