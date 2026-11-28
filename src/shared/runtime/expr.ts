/**
 * ThreadGardenX expression language. See docs/EXPRESSIONS.md.
 *
 * Hand-written tokenizer + recursive-descent parser producing a whitelisted
 * AST, and a tree-walking interpreter with hard caps. Variables are looked up
 * in a null-prototype map with an own-property check, so expressions can never
 * reach globals, prototypes or constructors. No eval / Function anywhere.
 */
import type { Value } from '../schema';

export const EXPR_LIMITS = {
  maxLength: 500,
  maxDepth: 20,
  maxSteps: 10_000,
  maxMillis: 50,
  maxStringLength: 10_000,
  maxArgs: 20,
} as const;

export class ExprError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExprError';
  }
}

export type Node =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'bool'; v: boolean }
  | { k: 'var'; name: string }
  | { k: 'unary'; op: 'not' | '-'; arg: Node }
  | { k: 'bin'; op: BinOp; l: Node; r: Node }
  | { k: 'call'; fn: FnName; args: Node[] };

type BinOp = '+' | '-' | '*' | '/' | '%' | '==' | '!=' | '<' | '>' | '<=' | '>=' | 'and' | 'or';
const FUNCTIONS = ['concat', 'length', 'number'] as const;
type FnName = (typeof FUNCTIONS)[number];

type Tok =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'id'; v: string }
  | { t: 'op'; v: string }
  | { t: 'eof' };

const OPS = ['==', '!=', '<=', '>=', '<', '>', '+', '-', '*', '/', '%', '(', ')', ','];

export function tokenize(src: string): Tok[] {
  if (src.length > EXPR_LIMITS.maxLength) throw new ExprError('Expression is too long (max 500 characters).');
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src.charAt(i);
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }
    if ((c >= '0' && c <= '9') || (c === '.' && /[0-9]/.test(src.charAt(i + 1)))) {
      let j = i;
      while (j < src.length && /[0-9]/.test(src.charAt(j))) j++;
      if (src.charAt(j) === '.') {
        j++;
        while (j < src.length && /[0-9]/.test(src.charAt(j))) j++;
      }
      const v = Number(src.slice(i, j));
      if (!Number.isFinite(v)) throw new ExprError('Number is too large.');
      out.push({ t: 'num', v });
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let s = '';
      for (;;) {
        if (j >= src.length) throw new ExprError('Unterminated string.');
        const d = src.charAt(j);
        if (d === c) break;
        if (d === '\\') {
          const e = src.charAt(j + 1);
          const map: Record<string, string> = { n: '\n', t: '\t', '\\': '\\', '"': '"', "'": "'" };
          const rep = Object.prototype.hasOwnProperty.call(map, e) ? map[e] : undefined;
          if (rep === undefined) throw new ExprError('Unknown escape in string.');
          s += rep;
          j += 2;
          continue;
        }
        s += d;
        j++;
      }
      out.push({ t: 'str', v: s });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src.charAt(j))) j++;
      out.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) {
      out.push({ t: 'op', v: op });
      i += op.length;
      continue;
    }
    throw new ExprError(`Unexpected character '${c}'.`);
  }
  out.push({ t: 'eof' });
  return out;
}

/**
 * Grammar (lowest to highest precedence):
 *   or      := and ('or' and)*
 *   and     := eq ('and' eq)*
 *   eq      := cmp (('=='|'!=') cmp)*
 *   cmp     := add (('<'|'>'|'<='|'>=') add)*
 *   add     := mul (('+'|'-') mul)*
 *   mul     := unary (('*'|'/'|'%') unary)*
 *   unary   := ('not'|'-') unary | primary
 *   primary := NUMBER | STRING | 'true' | 'false' | IDENT | FN '(' args ')' | '(' or ')'
 */
export function parse(src: string): Node {
  const toks = tokenize(src);
  let pos = 0;
  let depth = 0;
  const peek = () => toks[pos] ?? { t: 'eof' as const };
  const isOp = (v: string) => {
    const t = peek();
    return (t.t === 'op' || t.t === 'id') && t.v === v;
  };
  const expectOp = (v: string) => {
    if (!isOp(v)) throw new ExprError(`Expected '${v}'.`);
    pos++;
  };
  const enter = () => {
    if (++depth > EXPR_LIMITS.maxDepth) throw new ExprError('Expression is nested too deeply.');
  };

  // Depth counts real nesting: parentheses, function calls and unary
  // operators. Flat chains such as `a + b + c` do not add depth.
  const binary = (next: () => Node, ops: readonly BinOp[]) => (): Node => {
    let l = next();
    for (;;) {
      const op = ops.find((o) => isOp(o));
      if (!op) break;
      pos++;
      const r = next();
      l = { k: 'bin', op, l, r };
    }
    return l;
  };

  const primary = (): Node => {
    const t = peek();
    switch (t.t) {
      case 'num':
        pos++;
        return { k: 'num', v: t.v };
      case 'str':
        pos++;
        return { k: 'str', v: t.v };
      case 'id': {
        pos++;
        if (t.v === 'true' || t.v === 'false') return { k: 'bool', v: t.v === 'true' };
        if (['and', 'or', 'not', 'null'].includes(t.v)) throw new ExprError(`Unexpected '${t.v}'.`);
        if (isOp('(')) {
          if (!(FUNCTIONS as readonly string[]).includes(t.v)) throw new ExprError(`Unknown function '${t.v}'.`);
          pos++;
          enter();
          const args: Node[] = [];
          if (!isOp(')')) {
            for (;;) {
              args.push(orExpr());
              if (args.length > EXPR_LIMITS.maxArgs) throw new ExprError('Too many arguments.');
              if (isOp(',')) {
                pos++;
                continue;
              }
              break;
            }
          }
          expectOp(')');
          depth--;
          return { k: 'call', fn: t.v as FnName, args };
        }
        return { k: 'var', name: t.v };
      }
      case 'op':
        if (t.v === '(') {
          pos++;
          enter();
          const e = orExpr();
          expectOp(')');
          depth--;
          return e;
        }
        throw new ExprError(`Unexpected '${t.v}'.`);
      case 'eof':
        throw new ExprError('Unexpected end of expression.');
    }
  };

  const unary = (): Node => {
    if (isOp('not') || isOp('-')) {
      const op = (peek() as { v: string }).v as 'not' | '-';
      pos++;
      enter();
      const n: Node = { k: 'unary', op, arg: unary() };
      depth--;
      return n;
    }
    return primary();
  };

  const mul = binary(unary, ['*', '/', '%']);
  const add = binary(mul, ['+', '-']);
  const cmp = binary(add, ['<=', '>=', '<', '>']);
  const eq = binary(cmp, ['==', '!=']);
  const and = binary(eq, ['and']);
  const orExpr: () => Node = binary(and, ['or']);

  const ast = orExpr();
  if (peek().t !== 'eof') throw new ExprError('Unexpected text after expression.');
  return ast;
}

/** Shared per-event budget: steps and wall-clock time. */
export class Budget {
  steps = 0;
  private readonly start: number;
  constructor(
    private readonly maxSteps: number = EXPR_LIMITS.maxSteps,
    private readonly maxMillis: number = EXPR_LIMITS.maxMillis,
    private readonly now: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  ) {
    this.start = this.now();
  }
  tick(n = 1) {
    this.steps += n;
    if (this.steps > this.maxSteps) throw new ExprError('Script took too many steps.');
    if ((this.steps & 63) === 0 && this.now() - this.start > this.maxMillis) throw new ExprError('Script took too long.');
  }
}

export type Vars = Readonly<Record<string, Value>>;

/** Own-property lookup on a (null-prototype) map; never walks prototypes. */
export function lookupVar(vars: Vars, name: string): Value | undefined {
  return Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : undefined;
}

const toStr = (v: Value): string => (typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v) : v);
const truthy = (v: Value): boolean => (typeof v === 'boolean' ? v : typeof v === 'number' ? v !== 0 : v !== '');
const capStr = (s: string): string => {
  if (s.length > EXPR_LIMITS.maxStringLength) throw new ExprError('Text result is too long.');
  return s;
};
const num = (v: Value, op: string): number => {
  if (typeof v !== 'number') throw new ExprError(`'${op}' needs numbers.`);
  return v;
};
const finite = (n: number): number => {
  if (!Number.isFinite(n)) throw new ExprError('Number result is out of range.');
  return n;
};

export function evaluate(node: Node, vars: Vars, budget: Budget = new Budget()): Value {
  budget.tick();
  switch (node.k) {
    case 'num':
    case 'str':
    case 'bool':
      return node.v;
    case 'var': {
      const v = lookupVar(vars, node.name);
      if (v === undefined) throw new ExprError(`Unknown variable '${node.name}'.`);
      return v;
    }
    case 'unary': {
      const a = evaluate(node.arg, vars, budget);
      return node.op === 'not' ? !truthy(a) : finite(-num(a, '-'));
    }
    case 'bin': {
      if (node.op === 'and') return truthy(evaluate(node.l, vars, budget)) && truthy(evaluate(node.r, vars, budget));
      if (node.op === 'or') return truthy(evaluate(node.l, vars, budget)) || truthy(evaluate(node.r, vars, budget));
      const l = evaluate(node.l, vars, budget);
      const r = evaluate(node.r, vars, budget);
      switch (node.op) {
        case '+':
          if (typeof l === 'number' && typeof r === 'number') return finite(l + r);
          if (typeof l === 'string' || typeof r === 'string') return capStr(toStr(l) + toStr(r));
          throw new ExprError("'+' needs numbers or text.");
        case '-':
          return finite(num(l, '-') - num(r, '-'));
        case '*':
          return finite(num(l, '*') * num(r, '*'));
        case '/':
          if (num(r, '/') === 0) throw new ExprError('Division by zero.');
          return finite(num(l, '/') / num(r, '/'));
        case '%':
          if (num(r, '%') === 0) throw new ExprError('Division by zero.');
          return finite(num(l, '%') % num(r, '%'));
        case '==':
          return l === r;
        case '!=':
          return l !== r;
        case '<':
        case '>':
        case '<=':
        case '>=': {
          if (typeof l !== typeof r || typeof l === 'boolean')
            throw new ExprError(`'${node.op}' needs two numbers or two texts.`);
          const c = l < r ? -1 : l > r ? 1 : 0;
          return node.op === '<' ? c < 0 : node.op === '>' ? c > 0 : node.op === '<=' ? c <= 0 : c >= 0;
        }
      }
      throw new ExprError('Unknown operator.');
    }
    case 'call': {
      const args = node.args.map((a) => evaluate(a, vars, budget));
      switch (node.fn) {
        case 'concat': {
          let s = '';
          for (const a of args) s = capStr(s + toStr(a));
          return s;
        }
        case 'length':
          if (args.length !== 1) throw new ExprError('length() takes one argument.');
          return Array.from(toStr(args[0] as Value)).length;
        case 'number': {
          if (args.length !== 1) throw new ExprError('number() takes one argument.');
          const a = args[0] as Value;
          if (typeof a === 'number') return a;
          if (typeof a === 'boolean') return a ? 1 : 0;
          const t = a.trim();
          if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) throw new ExprError(`Cannot turn '${t.slice(0, 20)}' into a number.`);
          return finite(Number(t));
        }
      }
    }
  }
}

/** Parse + evaluate with caps. Throws ExprError on any problem. */
export function run(src: string, vars: Vars, budget: Budget = new Budget()): Value {
  return evaluate(parse(src), vars, budget);
}

/** Validate syntax only (for the editor). Returns an error message or null. */
export function checkSyntax(src: string): string | null {
  try {
    parse(src);
    return null;
  } catch (e) {
    return e instanceof ExprError ? e.message : 'Invalid expression.';
  }
}

export { truthy, toStr as valueToString };
