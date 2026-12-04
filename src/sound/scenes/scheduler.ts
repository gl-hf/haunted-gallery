/**
 * Random one-shot scheduler for the scene soundscapes. Plain setTimeout (not the Tone Transport), so it costs
 * nothing while stopped and keeps working if the Transport stalls. SoundManager runs it only while sound is
 * enabled, unmuted, not paused and a scene is set.
 */
import { nextOneShotDelay } from './policy';

export class OneShotScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private wanted = false;

  constructor(
    private readonly fire: () => void,
    private readonly rand: () => number = Math.random,
  ) {}

  get running(): boolean {
    return this.wanted;
  }

  /** Idempotent. Turning it on (again) schedules the next shot 8–30 s from now. */
  setRunning(on: boolean): void {
    if (on === this.wanted) return;
    this.wanted = on;
    if (on) this.arm();
    else this.clear();
  }

  stop(): void {
    this.setRunning(false);
  }

  private arm(): void {
    this.clear();
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        this.fire();
      } finally {
        if (this.wanted && this.timer === null) this.arm();
      }
    }, nextOneShotDelay(this.rand));
  }

  private clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
