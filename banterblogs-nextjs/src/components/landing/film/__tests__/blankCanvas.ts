/** Some rigs draw a surface on a canvas. In the worker, and in a test, it takes every call and draws nothing. */
export class BlankCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  getContext() {
    const pixels = (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    });
    const answers: Record<string, unknown> = {
      canvas: this,
      getImageData: (_x: number, _y: number, width: number, height: number) => pixels(width, height),
      createImageData: pixels,
      measureText: (text: string) => ({ width: text.length * 8 }),
    };
    const nothing = { addColorStop: () => {}, setTransform: () => {} };
    return new Proxy(answers, { get: (known, name: string) => known[name] ?? (() => nothing) });
  }
}
