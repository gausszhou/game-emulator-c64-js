import { SCREEN } from "@gausszhou/core";

/** 把 384×272 的 RGBA 帧缓冲放大到画布上。 */
export class Screen {
  private readonly canvas: HTMLCanvasElement;
  private scale: number;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly offscreen: HTMLCanvasElement;
  private readonly offscreenCtx: CanvasRenderingContext2D;
  private readonly imageData: ImageData;

  constructor(canvas: HTMLCanvasElement, scale = 2) {
    this.canvas = canvas;
    this.scale = scale;
    this.canvas.width = SCREEN.width * scale;
    this.canvas.height = SCREEN.height * scale;

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法获取 2D 画布上下文");
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;

    this.offscreen = document.createElement("canvas");
    this.offscreen.width = SCREEN.width;
    this.offscreen.height = SCREEN.height;
    const offscreenCtx = this.offscreen.getContext("2d");
    if (!offscreenCtx) throw new Error("无法获取离屏画布上下文");
    this.offscreenCtx = offscreenCtx;

    this.imageData = new ImageData(SCREEN.width, SCREEN.height);
  }

  setScale(scale: number): void {
    this.scale = Math.max(1, Math.min(4, scale));
    this.canvas.width = SCREEN.width * this.scale;
    this.canvas.height = SCREEN.height * this.scale;
    this.ctx.imageSmoothingEnabled = false;
  }

  get currentScale(): number {
    return this.scale;
  }

  render(frame: Uint8ClampedArray): void {
    this.imageData.data.set(frame);
    this.offscreenCtx.putImageData(this.imageData, 0, 0);
    this.ctx.drawImage(this.offscreen, 0, 0, this.canvas.width, this.canvas.height);
  }
}
