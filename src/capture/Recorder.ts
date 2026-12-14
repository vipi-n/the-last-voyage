import * as THREE from 'three';

export interface CaptureCallbacks {
  renderAtCurrentTime: () => void;
  getAudioStream: () => MediaStream | null;
  onRecordStateChange: (recording: boolean, statusText?: string) => void;
}

/**
 * Handles high-resolution 4K PNG frame snapshots and real-time browser MediaRecorder
 * WebM capture (merging WebGL canvas video with procedural Web Audio stream when active).
 */
export class CinematicRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private recording = false;

  public isRecording(): boolean {
    return this.recording;
  }

  /**
   * Renders an instantaneous crisp 3840x2160 (4K) frame off-aspect-safely and triggers PNG download.
   */
  public capture4KSnapshot(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    callbacks: CaptureCallbacks,
    timestampSec: number
  ): void {
    const prevSize = new THREE.Vector2();
    renderer.getSize(prevSize);
    const prevDpr = renderer.getPixelRatio();
    const prevAspect = camera.aspect;

    try {
      renderer.setPixelRatio(1);
      renderer.setSize(3840, 2160, false);
      camera.aspect = 16 / 9;
      camera.updateProjectionMatrix();

      callbacks.renderAtCurrentTime();

      const dataUrl = renderer.domElement.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `the-last-voyage-t${timestampSec.toFixed(2)}s-4k.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      renderer.setPixelRatio(prevDpr);
      renderer.setSize(prevSize.x, prevSize.y, false);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      callbacks.renderAtCurrentTime();
    }
  }

  /**
   * Toggles WebM video capture via MediaRecorder API (includes procedural audio track if enabled).
   */
  public toggleRecording(canvas: HTMLCanvasElement, callbacks: CaptureCallbacks): void {
    if (this.recording && this.mediaRecorder) {
      this.mediaRecorder.stop();
      return;
    }

    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      callbacks.onRecordStateChange(false, 'MediaRecorder unsupported in this browser');
      return;
    }

    const canvasStream = canvas.captureStream(60);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    const audioStream = callbacks.getAudioStream();
    if (audioStream) {
      tracks.push(...audioStream.getAudioTracks());
    }

    const combined = new MediaStream(tracks);
    const preferredTypes = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9',
      'video/webm'
    ];
    const mimeType = preferredTypes.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

    try {
      this.chunks = [];
      this.mediaRecorder = mimeType
        ? new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 14_000_000 })
        : new MediaRecorder(combined);

      this.mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
      };

      this.mediaRecorder.onstop = () => {
        this.recording = false;
        callbacks.onRecordStateChange(false);
        const blob = new Blob(this.chunks, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'the-last-voyage-capture.webm';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      };

      this.mediaRecorder.start(250);
      this.recording = true;
      callbacks.onRecordStateChange(true);
    } catch {
      this.recording = false;
      callbacks.onRecordStateChange(false, 'Recording failed to start');
    }
  }
}
