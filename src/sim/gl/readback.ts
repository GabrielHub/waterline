import type { WebGLRenderer, WebGLRenderTarget } from "three";

/**
 * Brings a small picture of half floats back from the graphics card, some frames later. Asks for it in the frame loop
 * and always into the same buffer. Browsers then keep a copy at hand, and reading it does not wait for the card.
 */
export class Readback {
  private buffer: WebGLBuffer | null = null;
  private done: WebGLSync | null = null;

  /** Call once per frame, before anything is drawn. True when `out` has been filled. */
  take(r: WebGLRenderer, out: Uint16Array): boolean {
    const gl = r.getContext() as WebGL2RenderingContext;
    if (!this.done || gl.getSyncParameter(this.done, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    this.forget(gl);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return true;
  }

  ask(r: WebGLRenderer, from: WebGLRenderTarget) {
    if (this.done) return;
    const gl = r.getContext() as WebGL2RenderingContext,
      { width, height } = from;
    r.setRenderTarget(from);
    if (!this.buffer) {
      this.buffer = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, width * height * 8, gl.DYNAMIC_READ);
    } else gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.HALF_FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  }

  /** The graphics context was lost, and the buffer with it. */
  lost() {
    this.buffer = this.done = null;
  }

  dispose(r: WebGLRenderer) {
    const gl = r.getContext() as WebGL2RenderingContext;
    this.forget(gl);
    gl.deleteBuffer(this.buffer);
    this.buffer = null;
  }

  private forget(gl: WebGL2RenderingContext) {
    gl.deleteSync(this.done);
    this.done = null;
  }
}
