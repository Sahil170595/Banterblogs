// Keeps a list of everything a context is asked to make, so that what three.js
// holds on to for itself can be given back too, and the same canvas can carry
// another film.

const KINDS = ['Texture', 'Buffer', 'Framebuffer', 'Renderbuffer', 'Program', 'Shader', 'VertexArray'] as const;
type Kind = (typeof KINDS)[number];
type Make = (...args: unknown[]) => object | null;
type Drop = (thing: object) => void;
/** create* and delete* of a context, which all have this shape. */
type Workshop = Record<`create${Kind}`, Make> & Record<`delete${Kind}`, Drop>;

export interface Ledger {
  /** Deletes what is left, and stops watching. */
  close(): void;
}

export function keepLedger(gl: WebGL2RenderingContext): Ledger {
  // every kind is handled alike, which the context's own types cannot say
  const context = gl as unknown as Workshop;
  const made = KINDS.map((kind) => {
    const things = new Set<object>();
    const make = context[`create${kind}`];
    const drop = context[`delete${kind}`];
    // these hide the context's own methods until they are deleted again
    context[`create${kind}`] = (...args) => {
      const thing = make.apply(gl, args);
      if (thing) things.add(thing);
      return thing;
    };
    context[`delete${kind}`] = (thing) => {
      things.delete(thing);
      drop.call(gl, thing);
    };
    return { kind, things };
  });
  return {
    close() {
      for (const { kind, things } of made) {
        for (const thing of [...things]) context[`delete${kind}`](thing);
        Reflect.deleteProperty(context, `create${kind}`);
        Reflect.deleteProperty(context, `delete${kind}`);
      }
    },
  };
}
