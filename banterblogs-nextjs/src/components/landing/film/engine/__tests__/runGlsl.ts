// Runs functions of a shader from its own text, with every number rounded to 32 bits as a graphics card does, so that a
// test measures the shader and not a copy of it. It knows as much of GLSL as those functions use: numbers, vectors and
// their parts, a vector turned by a matrix, out parameters, if, for and return. A texture is a function that the test
// hands over. Anything else throws.

export type Value = number | boolean | readonly number[];
/** A variable. For an out parameter a test hands over one of these, and finds the answer in it. */
export interface Cell {
  value?: Value;
}
/** What textureLod() finds at a place. */
export type Texture = (at: readonly number[], lod: number) => Value;
type Locals = Map<string, Cell>;
type Run = (locals: Locals) => Value;
/** says true when the function has returned */
type Act = (locals: Locals, result: Cell) => boolean;
interface Parameter {
  name: string;
  isOut: boolean;
}
interface Func {
  parameters: readonly Parameter[];
  body: Act;
}

const TOKEN =
  /\/\/[^\n]*|#[^\n]*|\s+|((?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|<<|>>|[-+*/^]=|[<>=!]=|&&|\|\||\+\+|--|\S)/g;
const TYPE = /^(void|float|int|bool|vec[234]|mat[234])$/;
const QUALIFIER = /^(uniform|const|in|out|inout|highp|flat)$/;
const NAME = /^[A-Za-z_]\w*$/;
const PARTS = 'xyzw';

const { fround, hypot } = Math;
const isList = (value: Value): value is readonly number[] => typeof value === 'object';
const isCell = (given: Value | Cell): given is Cell => typeof given === 'object' && !Array.isArray(given);
const rounded = (value: Value): Value => (typeof value === 'number' ? fround(value) : isList(value) ? value.map(fround) : value);
function num(value: Value): number {
  if (typeof value !== 'number') throw new Error(`a number was wanted, not ${JSON.stringify(value)}`);
  return value;
}
function list(value: Value): readonly number[] {
  if (!isList(value)) throw new Error(`a vector was wanted, not ${JSON.stringify(value)}`);
  return value;
}

/** Does it to every part, with single numbers as wide as the widest of the others. */
function each(does: (...parts: number[]) => number) {
  return (...values: Value[]): Value => {
    const widest = values.find(isList)?.length;
    if (widest === undefined) return fround(does(...values.map(num)));
    if (values.some((value) => isList(value) && value.length !== widest)) throw new Error('vectors of two sizes');
    return Array.from({ length: widest }, (_, i) => fround(does(...values.map((value) => (isList(value) ? value[i] : num(value))))));
  };
}
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, part, i) => fround(sum + fround(part * b[i])), 0);
const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high);
const vector = (size: number) => (...values: Value[]): Value => {
  const parts = values.flatMap((value) => (isList(value) ? value : [num(value)]));
  if (parts.length === 1) return Array<number>(size).fill(parts[0]);
  if (parts.length !== size) throw new Error(`${parts.length} numbers for a vec${size}`);
  return parts;
};

/** A matrix is kept column by column. */
const columnOf = (matrix: readonly number[], i: number, size = Math.sqrt(matrix.length)) => matrix.slice(i * size, (i + 1) * size);
/** A vector and a matrix, whichever comes first. */
function turned(a: readonly number[], b: readonly number[]): Value {
  const size = Math.min(a.length, b.length);
  if (Math.max(a.length, b.length) !== size ** 2) throw new Error('a vector and a matrix of two sizes');
  return a.length < b.length ? a.map((_, i) => dot(a, columnOf(b, i))) : b.map((_, i) => dot(b, b.map((__, j) => a[j * size + i])));
}

const add = each((a, b) => a + b);
const take = each((a, b) => a - b);
const divide = each((a, b) => a / b);
const times = each((a, b) => a * b);
const BINARY: Record<string, (a: Value, b: Value) => Value> = {
  '+': add,
  '-': take,
  '/': divide,
  '*': (a, b) => {
    if (!isList(a) || !isList(b)) return times(a, b);
    if (a.length !== b.length) return turned(a, b);
    if (a.length > PARTS.length) throw new Error('products of matrices are not known here');
    return times(a, b);
  },
  '<': (a, b) => num(a) < num(b),
  '>': (a, b) => num(a) > num(b),
  '<=': (a, b) => num(a) <= num(b),
  '>=': (a, b) => num(a) >= num(b),
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
};
/** from the loosest to the tightest */
const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/']];

const BUILT_IN: Record<string, (...values: Value[]) => Value> = {
  sin: each(Math.sin),
  cos: each(Math.cos),
  tan: each(Math.tan),
  asin: each(Math.asin),
  acos: each(Math.acos),
  atan: each((y, x = 1) => Math.atan2(y, x)),
  sqrt: each(Math.sqrt),
  exp: each(Math.exp),
  log: each(Math.log),
  log2: each(Math.log2),
  exp2: each((x) => 2 ** x),
  floor: each(Math.floor),
  pow: each((x, power) => {
    // a GPU may answer with no number, whatever the power is
    if (x < 0) throw new Error(`a power of ${x}, which is less than 0`);
    return x ** power;
  }),
  abs: each(Math.abs),
  min: each((a, b) => Math.min(a, b)),
  max: each((a, b) => Math.max(a, b)),
  clamp: each(clamp),
  mix: each((a, b, share) => a + (b - a) * share),
  fract: each((x) => x - Math.floor(x)),
  smoothstep: each((from, to, x) => {
    const t = clamp((x - from) / (to - from), 0, 1);
    return t * t * (3 - 2 * t);
  }),
  dot: (a, b) => dot(list(a), list(b)),
  length: (a) => fround(hypot(...list(a))),
  normalize: (a) => {
    const long = hypot(...list(a));
    return list(a).map((part) => fround(part / long));
  },
  cross: (a, b) => {
    const [[ax, ay, az], [bx, by, bz]] = [list(a), list(b)];
    return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx].map(fround);
  },
  outerProduct: (a, b) => list(b).flatMap((of) => list(a).map((part) => fround(part * of))),
  vec2: vector(2),
  vec3: vector(3),
  vec4: vector(4),
  // one number down the middle of it, or the corner of a larger one
  mat3: (value) => [0, 1, 2].flatMap((across) => [0, 1, 2].map((down) => (isList(value) ? value[across * 4 + down] : down === across ? num(value) : 0))),
  float: (value) => Number(value),
  int: each(Math.trunc),
};

export class Glsl {
  private readonly tokens: string[];
  private at = 0;
  /** where the text of each function and of each first value begins, which is read when it is asked for */
  private readonly functionsAt = new Map<string, number>();
  private readonly globalsAt = new Map<string, number>();
  private readonly functions = new Map<string, Func>();
  private readonly globals = new Map<string, Cell>();

  constructor(
    source: string,
    uniforms: Record<string, Value> = {},
    private readonly textures: Record<string, Texture> = {},
  ) {
    this.tokens = [...source.matchAll(TOKEN)].flatMap(([, token]) => (token ? [token] : []));
    this.scan();
    this.set(uniforms);
  }

  set(values: Record<string, Value>): void {
    for (const [name, value] of Object.entries(values)) this.global(name).value = rounded(value);
  }

  get(name: string): Value {
    return valueOf(name, this.global(name));
  }

  call(name: string, ...given: (Value | Cell)[]): Value {
    return this.run(name, given.map((value) => (isCell(value) ? value : { value: rounded(value) })));
  }

  private run(name: string, given: readonly Cell[]): Value {
    const { parameters, body } = this.func(name);
    if (given.length !== parameters.length) throw new Error(`${name} takes ${parameters.length}, not ${given.length}`);
    const locals: Locals = new Map(parameters.map(({ name: own, isOut }, i) => [own, isOut ? given[i] : { value: given[i].value }]));
    const result: Cell = {};
    body(locals, result);
    return result.value ?? 0;
  }

  // ---- the text as a whole

  private scan(): void {
    const { tokens } = this;
    while (this.at < tokens.length) {
      const from = this.at;
      let depth = 0;
      // to the end of this declaration, or to the body of this function
      while (this.at < tokens.length && !(depth === 0 && /^[;{]$/.test(tokens[this.at]))) {
        if (/^[([]$/.test(tokens[this.at])) depth++;
        if (/^[)\]]$/.test(tokens[this.at])) depth--;
        this.at++;
      }
      if (tokens[this.at] === '{') {
        if (tokens[from + 2] === '(') this.functionsAt.set(tokens[from + 1], from + 2);
        this.skipBlock();
      } else this.noteGlobals(from, this.at++);
    }
  }

  private skipBlock(): void {
    let depth = 0;
    do {
      if (this.tokens[this.at] === '{') depth++;
      if (this.tokens[this.at] === '}') depth--;
      this.at++;
    } while (depth > 0);
  }

  private noteGlobals(from: number, to: number): void {
    const { tokens, globalsAt } = this;
    let i = from;
    while (QUALIFIER.test(tokens[i])) i++;
    let depth = 0;
    for (let isNext = true; ++i < to; ) {
      if (isNext && NAME.test(tokens[i])) globalsAt.set(tokens[i], i + 1);
      if (/^[([]$/.test(tokens[i])) depth++;
      if (/^[)\]]$/.test(tokens[i])) depth--;
      isNext = depth === 0 && tokens[i] === ',';
    }
  }

  private global(name: string): Cell {
    const known = this.globals.get(name);
    if (known) return known;
    const at = this.globalsAt.get(name);
    if (at === undefined) throw new Error(`no "${name}" in this shader`);
    const cell: Cell = {};
    this.globals.set(name, cell);
    if (this.tokens[at] === '=') cell.value = this.readAt(at + 1, () => this.expression())(new Map());
    return cell;
  }

  private func(name: string): Func {
    const known = this.functions.get(name);
    if (known) return known;
    const at = this.functionsAt.get(name);
    if (at === undefined) throw new Error(`no function "${name}" in this shader`);
    const made = this.readAt(at, () => ({ parameters: this.parameters(), body: this.statement() }));
    this.functions.set(name, made);
    return made;
  }

  private readAt<T>(at: number, read: () => T): T {
    const before = this.at;
    this.at = at;
    const made = read();
    this.at = before;
    return made;
  }

  // ---- its parts, from here on

  private isAt(token: string): boolean {
    return this.tokens[this.at] === token;
  }
  private next(): string {
    return this.tokens[this.at++];
  }
  private skips(token: string): boolean {
    if (!this.isAt(token)) return false;
    this.at++;
    return true;
  }
  private expect(token: string): void {
    if (!this.skips(token)) throw new Error(`"${token}" was wanted before "${this.tokens.slice(this.at, this.at + 8).join(' ')}"`);
  }

  private parameters(): Parameter[] {
    const parameters: Parameter[] = [];
    this.expect('(');
    while (!this.skips(')')) {
      let isOut = false;
      while (QUALIFIER.test(this.tokens[this.at])) isOut = this.next().endsWith('out') || isOut;
      this.at++;
      parameters.push({ name: this.next(), isOut });
      this.skips(',');
    }
    return parameters;
  }

  private statement(): Act {
    if (this.skips('{')) {
      const acts: Act[] = [];
      while (!this.skips('}')) acts.push(this.statement());
      return (locals, result) => acts.some((act) => act(locals, result));
    }
    if (this.skips('return')) {
      const gives = this.isAt(';') ? null : this.expression();
      this.expect(';');
      return (locals, result) => {
        if (gives) result.value = gives(locals);
        return true;
      };
    }
    if (this.skips('if')) {
      this.expect('(');
      const asks = this.expression();
      this.expect(')');
      const then = this.statement();
      const otherwise = this.skips('else') ? this.statement() : null;
      return (locals, result) => (asks(locals) === true ? then(locals, result) : (otherwise?.(locals, result) ?? false));
    }
    if (this.skips('for')) {
      this.expect('(');
      const begin = this.simple();
      const asks = this.expression();
      this.expect(';');
      const step = this.expression();
      this.expect(')');
      const body = this.statement();
      return (locals, result) => {
        for (begin(locals); asks(locals) === true; step(locals)) if (body(locals, result)) return true;
        return false;
      };
    }
    const act = this.simple();
    return (locals) => {
      act(locals);
      return false;
    };
  }

  /** A declaration, or something that is worked out. */
  private simple(): (locals: Locals) => void {
    this.skips('const');
    if (!TYPE.test(this.tokens[this.at]) || this.tokens[this.at + 1] === '(') {
      const act = this.expression();
      this.expect(';');
      return act;
    }
    this.at++;
    const made: { name: string; first: Run | null }[] = [];
    do made.push({ name: this.next(), first: this.skips('=') ? this.expression() : null });
    while (this.skips(','));
    this.expect(';');
    return (locals) => {
      for (const { name, first } of made) locals.set(name, first ? { value: first(locals) } : {});
    };
  }

  private expression(): Run {
    const target = this.tokens[this.at];
    const how = this.tokens[this.at + 1];
    if (NAME.test(target) && /^[-+*/]?=$|^\+\+$/.test(how)) {
      this.at += 2;
      const gives = how === '++' ? () => 1 : this.expression();
      return (locals) => {
        const cell = this.cell(target, locals);
        const value = gives(locals);
        return (cell.value = how === '=' ? value : BINARY[how[0]](valueOf(target, cell), value));
      };
    }
    const asks = this.level(0);
    if (!this.skips('?')) return asks;
    const then = this.expression();
    this.expect(':');
    const otherwise = this.expression();
    return (locals) => (asks(locals) === true ? then(locals) : otherwise(locals));
  }

  private level(depth: number): Run {
    if (depth === LEVELS.length) return this.unary();
    let left = this.level(depth + 1);
    while (LEVELS[depth].includes(this.tokens[this.at])) {
      const [a, sign, b] = [left, this.next(), this.level(depth + 1)];
      if (sign === '||') left = (locals) => a(locals) === true || b(locals);
      else if (sign === '&&') left = (locals) => a(locals) === true && b(locals);
      else left = (locals) => BINARY[sign](a(locals), b(locals));
    }
    return left;
  }

  private unary(): Run {
    if (this.skips('-')) {
      const of = this.unary();
      return (locals) => take(0, of(locals));
    }
    if (this.skips('!')) {
      const of = this.unary();
      return (locals) => of(locals) !== true;
    }
    let value = this.primary();
    while (this.isAt('.') || this.isAt('[')) {
      const whole = value;
      if (this.next() === '[') {
        const which = this.expression();
        this.expect(']');
        value = (locals) => {
          const [of, i] = [list(whole(locals)), num(which(locals))];
          return of.length > PARTS.length ? columnOf(of, i) : of[i];
        };
        continue;
      }
      const parts = [...this.next()].map((part) => PARTS.indexOf(part));
      if (parts.includes(-1)) throw new Error('only x, y, z and w are known as parts');
      value = (locals) => {
        const of = list(whole(locals));
        return parts.length === 1 ? of[parts[0]] : parts.map((part) => of[part]);
      };
    }
    return value;
  }

  private primary(): Run {
    if (this.skips('(')) {
      const inner = this.expression();
      this.expect(')');
      return inner;
    }
    const token = this.next();
    if (/^[\d.]/.test(token)) {
      const value = fround(Number(token));
      return () => value;
    }
    if (token === 'true' || token === 'false') return () => token === 'true';
    if (!NAME.test(token)) throw new Error(`"${token}" is not known here`);
    if (!this.skips('(')) return (locals) => valueOf(token, this.cell(token, locals));
    return this.callOf(token);
  }

  private callOf(name: string): Run {
    const names: (string | null)[] = [];
    const given: Run[] = [];
    while (!this.skips(')')) {
      // an out parameter is given a variable by its name
      names.push(/^[,)]$/.test(this.tokens[this.at + 1]) && NAME.test(this.tokens[this.at]) ? this.tokens[this.at] : null);
      given.push(this.expression());
      this.skips(',');
    }
    if (name === 'textureLod') {
      const [sampler] = names;
      const texture = this.textures[sampler ?? ''];
      if (!texture) throw new Error(`no texture "${sampler}" was handed over`);
      return (locals) => texture(list(given[1](locals)), num(given[2](locals)));
    }
    const builtIn = BUILT_IN[name];
    if (builtIn) return (locals) => builtIn(...given.map((value) => value(locals)));
    return (locals) => {
      const { parameters } = this.func(name);
      const cells = given.map((value, i) => {
        const own = names[i];
        return parameters[i]?.isOut && own ? this.cell(own, locals) : { value: value(locals) };
      });
      return this.run(name, cells);
    };
  }

  private cell(name: string, locals: Locals): Cell {
    return locals.get(name) ?? this.global(name);
  }
}

function valueOf(name: string, { value }: Cell): Value {
  if (value === undefined) throw new Error(`"${name}" has no value yet`);
  return value;
}
