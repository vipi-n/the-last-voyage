import { DURATION } from '../core/SceneState';

export interface ControlsCallbacks {
  onTogglePlay: () => void;
  onRestart: () => void;
  onToggleFullscreen: () => void;
}

/**
 * Pure zero-text, zero-button cinema interface:
 * hairline progress whisper + silent keyboard shortcuts (Space, R, F).
 */
export class HudControls {
  private readonly miniProgressFill = document.getElementById('mini-progress-fill')!;

  constructor(callbacks: ControlsCallbacks) {
    window.addEventListener('keydown', (ev) => {
      if (ev.code === 'Space') {
        ev.preventDefault();
        callbacks.onTogglePlay();
      } else if (ev.key === 'r' || ev.key === 'R') {
        callbacks.onRestart();
      } else if (ev.key === 'f' || ev.key === 'F') {
        callbacks.onToggleFullscreen();
      }
    });
  }

  public setCleanCaptureMode(clean: boolean): void {
    document.body.classList.toggle('clean-capture', clean);
  }

  public updateProgress(time: number): void {
    this.miniProgressFill.style.width = `${(time / DURATION) * 100}%`;
  }
}
