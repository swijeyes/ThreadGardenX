/**
 * Stack file schema (Zod). Mirrors src-tauri/src/model.rs — keep in sync; the
 * shared fixtures in /fixtures are checked by both test suites.
 *
 * Every object is strict (unknown keys rejected), every string, array and
 * number is bounded. `validateStack` adds the cross-field checks.
 */
import { z } from 'zod';
import { sniffImage, MAX_DIMENSION, MAX_PIXELS } from './imagecheck';

export const LIMITS = {
  schemaVersion: 2,
  maxCards: 500,
  maxElementsPerCard: 200,
  maxAssetBytes: 5 * 1024 * 1024,
  maxStackFileBytes: 50 * 1024 * 1024,
  maxAssets: 500,
  maxVariables: 200,
  maxActionsPerList: 50,
  maxActionDepth: 8,
  maxExprLen: 500,
  maxUrlLen: 2048,
  maxNameLen: 200,
  maxTextLen: 20_000,
  maxValueStringLen: 10_000,
  maxListItems: 200,
  maxListItemLen: 500,
  maxAltLen: 500,
  maxIdLen: 64,
  maxTimestampLen: 40,
  coordMin: -2000,
  coordMax: 4000,
  sizeMin: 1,
  sizeMax: 4000,
  zMax: 100_000,
  mapCoordAbsMax: 100_000,
  fontMin: 8,
  fontMax: 96,
  maxMediaBytes: 512 * 1024 * 1024,
  maxDropMediaBytes: 200 * 1024 * 1024,
  maxMediaFiles: 64,
  maxPackageBytes: 2 * 1024 * 1024 * 1024,
  maxMediaName: 200,
} as const;

export const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype'] as const;
export const RESERVED_WORDS = ['true', 'false', 'and', 'or', 'not', 'null'] as const;
export const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const VIDEO_MIMES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/ogg'] as const;
export const AUDIO_MIMES = ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/webm', 'audio/ogg'] as const;
export const MEDIA_MIMES = [...VIDEO_MIMES, ...AUDIO_MIMES] as const;
export const THEME_TOKENS = ['bg', 'panel', 'surface', 'border', 'text', 'muted', 'accent', 'select'] as const;

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const VAR_RE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** Length in Unicode scalar values, matching Rust's `chars().count()`. */
export const charCount = (s: string): number => {
  return Array.from(s).length;
};

const isForbidden = (s: string) => (FORBIDDEN_KEYS as readonly string[]).includes(s);

export const isValidId = (s: string) => ID_RE.test(s) && !isForbidden(s);
export const isValidVarName = (s: string) =>
  VAR_RE.test(s) && !isForbidden(s) && !(RESERVED_WORDS as readonly string[]).includes(s);
export const isValidColor = (s: string) =>
  (THEME_TOKENS as readonly string[]).includes(s) || HEX_RE.test(s);

const str = (max: number) => z.string().refine((s) => charCount(s) <= max, { message: 'text is too long' });
const name = str(LIMITS.maxNameLen).refine((s) => s.trim().length > 0, { message: 'name must not be empty' });
const id = z.string().refine(isValidId, { message: 'invalid id' });
const varName = z.string().refine(isValidVarName, { message: 'invalid variable name' });
const color = z.string().refine(isValidColor, { message: 'invalid color' });
const num = (min: number, max: number) => z.number().finite().min(min).max(max);

export const ValueSchema = z.union([z.boolean(), z.number().finite(), str(LIMITS.maxValueStringLen)]);
export type Value = z.infer<typeof ValueSchema>;

export const TransitionSchema = z.enum(['none', 'fade', 'slideLeft', 'slideRight']);
export type Transition = z.infer<typeof TransitionSchema>;

const goToTarget = z.string().refine((s) => s === 'next' || s === 'prev' || s === 'back' || isValidId(s), {
  message: 'invalid page target',
});

const webUrlShape = z
  .string()
  .max(LIMITS.maxUrlLen)
  .refine((s) => s === '' || isWebUrl(s), { message: 'only http and https links are allowed' });

const isControl = (c: string) => {
  const n = c.codePointAt(0) ?? 0;
  return n < 0x20 || (n >= 0x7f && n <= 0x9f);
};

/** Client-side mirror of the Rust URL check (Rust re-validates before opening). */
export function isWebUrl(s: string): boolean {
  if (s.length > LIMITS.maxUrlLen || /\s/.test(s) || Array.from(s).some(isControl)) return false;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return false;
  }
  return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname !== '' && u.username === '' && u.password === '';
}

export type Action =
  | { type: 'goToCard'; target: string; transition: Transition }
  | { type: 'showHide'; elementId: string; mode: 'show' | 'hide' | 'toggle' }
  | { type: 'setValue'; targetKind: 'variable' | 'element'; target: string; expr: string }
  | { type: 'openUrl'; url: string }
  | { type: 'media'; elementId: string; mode: 'play' | 'pause' | 'toggle' | 'stop' }
  | { type: 'runIf'; expr: string; then: Action[]; else?: Action[] };

const expr = z.string().refine((s) => charCount(s) <= LIMITS.maxExprLen, { message: 'expression is too long' });

export const ActionSchema: z.ZodType<Action> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('goToCard'), target: goToTarget, transition: TransitionSchema }),
    z.strictObject({ type: z.literal('showHide'), elementId: id, mode: z.enum(['show', 'hide', 'toggle']) }),
    z
      .strictObject({
        type: z.literal('setValue'),
        targetKind: z.enum(['variable', 'element']),
        target: z.string(),
        expr,
      })
      .refine((a) => (a.targetKind === 'variable' ? isValidVarName(a.target) : isValidId(a.target)), {
        message: 'invalid set target',
      }),
    z.strictObject({ type: z.literal('openUrl'), url: webUrlShape }),
    z.strictObject({ type: z.literal('media'), elementId: id, mode: z.enum(['play', 'pause', 'toggle', 'stop']) }),
    z.strictObject({
      type: z.literal('runIf'),
      expr,
      then: z.array(ActionSchema).max(LIMITS.maxActionsPerList),
      else: z.array(ActionSchema).max(LIMITS.maxActionsPerList).optional(),
    }),
  ]),
) as z.ZodType<Action>;

const actionList = z.array(ActionSchema).max(LIMITS.maxActionsPerList);

const TextStyleSchema = z.strictObject({
  fontSize: z.number().int().min(LIMITS.fontMin).max(LIMITS.fontMax),
  textColor: color.optional(),
  fill: color.optional(),
});
export type TextStyle = z.infer<typeof TextStyleSchema>;

export const PropsSchemas = {
  text: z.strictObject({
    text: str(LIMITS.maxTextLen),
    align: z.enum(['left', 'center', 'right']),
    bold: z.boolean(),
    style: TextStyleSchema,
  }),
  button: z.strictObject({
    label: str(LIMITS.maxNameLen),
    variant: z.enum(['primary', 'secondary', 'plain']),
    style: TextStyleSchema,
  }),
  image: z.strictObject({
    assetId: id.optional(),
    alt: str(LIMITS.maxAltLen),
    fit: z.enum(['contain', 'cover', 'fill']),
  }),
  field: z.strictObject({
    placeholder: str(LIMITS.maxNameLen),
    value: str(LIMITS.maxTextLen),
    multiline: z.boolean(),
    variable: varName.optional(),
    style: TextStyleSchema,
  }),
  list: z.strictObject({
    items: z.array(str(LIMITS.maxListItemLen)).max(LIMITS.maxListItems),
    variable: varName.optional(),
    style: TextStyleSchema,
  }),
  hotspot: z.strictObject({
    label: str(LIMITS.maxNameLen),
    showOutline: z.boolean(),
  }),
  video: z.strictObject({
    mediaId: id.optional(),
    controls: z.boolean(),
    loop: z.boolean(),
    autoplay: z.boolean(),
    muted: z.boolean(),
  }),
  audio: z.strictObject({
    mediaId: id.optional(),
    controls: z.boolean(),
    loop: z.boolean(),
    autoplay: z.boolean(),
    muted: z.boolean(),
  }),
} as const;

export type ElementType = keyof typeof PropsSchemas;
export const ELEMENT_TYPES = Object.keys(PropsSchemas) as ElementType[];
export type PropsOf<T extends ElementType> = z.infer<(typeof PropsSchemas)[T]>;

const EventsSchema = z.strictObject({
  onClick: actionList.optional(),
  onChange: actionList.optional(),
});
export type Events = z.infer<typeof EventsSchema>;

const elementBase = {
  id,
  x: num(LIMITS.coordMin, LIMITS.coordMax),
  y: num(LIMITS.coordMin, LIMITS.coordMax),
  w: num(LIMITS.sizeMin, LIMITS.sizeMax),
  h: num(LIMITS.sizeMin, LIMITS.sizeMax),
  z: z.number().int().min(0).max(LIMITS.zMax),
  visible: z.boolean(),
  events: EventsSchema,
};

export const ElementSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...elementBase, type: z.literal('text'), props: PropsSchemas.text }),
  z.strictObject({ ...elementBase, type: z.literal('button'), props: PropsSchemas.button }),
  z.strictObject({ ...elementBase, type: z.literal('image'), props: PropsSchemas.image }),
  z.strictObject({ ...elementBase, type: z.literal('field'), props: PropsSchemas.field }),
  z.strictObject({ ...elementBase, type: z.literal('list'), props: PropsSchemas.list }),
  z.strictObject({ ...elementBase, type: z.literal('hotspot'), props: PropsSchemas.hotspot }),
  z.strictObject({ ...elementBase, type: z.literal('video'), props: PropsSchemas.video }),
  z.strictObject({ ...elementBase, type: z.literal('audio'), props: PropsSchemas.audio }),
]);
export type Element = z.infer<typeof ElementSchema>;
export type ElementOf<T extends ElementType> = Extract<Element, { type: T }>;

export const CardSchema = z.strictObject({
  id,
  name,
  background: z.strictObject({ color: color.optional(), assetId: id.optional() }),
  elements: z.array(ElementSchema).max(LIMITS.maxElementsPerCard),
  onOpen: actionList.optional(),
  mapPos: z
    .strictObject({
      x: num(-LIMITS.mapCoordAbsMax, LIMITS.mapCoordAbsMax),
      y: num(-LIMITS.mapCoordAbsMax, LIMITS.mapCoordAbsMax),
    })
    .optional(),
});
export type Card = z.infer<typeof CardSchema>;

export const AssetSchema = z.strictObject({
  mime: z.enum(IMAGE_MIMES),
  bytesBase64: z.string().max(Math.ceil(LIMITS.maxAssetBytes / 3) * 4 + 4),
});
export type Asset = z.infer<typeof AssetSchema>;

/**
 * Records are parsed into null-prototype objects and checked for forbidden
 * keys so a hostile file can never touch Object.prototype.
 */
const safeRecord = <T extends z.ZodTypeAny>(keyCheck: (k: string) => boolean, value: T, max: number) =>
  z
    .record(z.string(), value)
    .refine((r) => Object.keys(r).length <= max, { message: 'too many entries' })
    .refine((r) => Object.keys(r).every(keyCheck), { message: 'invalid key' })
    .transform((r) => Object.assign(Object.create(null) as Record<string, z.infer<T>>, r));

/** Audio/video metadata; the bytes live in the packaged garden, never in JSON. */
export const MediaInfoSchema = z
  .strictObject({
    mime: z.enum(MEDIA_MIMES),
    kind: z.enum(['audio', 'video']),
    name: str(LIMITS.maxMediaName).refine((s) => s.trim().length > 0, { message: 'name must not be empty' }),
    size: z.number().int().min(0).max(LIMITS.maxMediaBytes),
  })
  .refine((m) => m.mime.startsWith(m.kind === 'video' ? 'video/' : 'audio/'), { message: 'unsupported media type' });
export type MediaInfo = z.infer<typeof MediaInfoSchema>;

export const StackSchema = z.strictObject({
  schemaVersion: z.union([z.literal(1), z.literal(2)]),
  id,
  name,
  createdAt: z.string().max(LIMITS.maxTimestampLen),
  updatedAt: z.string().max(LIMITS.maxTimestampLen),
  cards: z.array(CardSchema).min(1, 'a garden needs at least one page').max(LIMITS.maxCards),
  variables: safeRecord(isValidVarName, ValueSchema, LIMITS.maxVariables),
  assets: safeRecord(isValidId, AssetSchema, LIMITS.maxAssets),
  media: safeRecord(isValidId, MediaInfoSchema, LIMITS.maxMediaFiles).optional(),
});
export type Stack = z.infer<typeof StackSchema>;

function actionDepth(actions: readonly Action[] | undefined, depth: number): number {
  if (!actions) return depth - 1;
  let max = depth;
  for (const a of actions) {
    if (a.type === 'runIf') {
      max = Math.max(max, actionDepth(a.then, depth + 1), actionDepth(a.else, depth + 1));
    }
  }
  return max;
}

export function decodeBase64(b64: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 !== 0) return null;
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function checkAsset(a: Asset): string | null {
  const bytes = decodeBase64(a.bytesBase64);
  if (!bytes) return 'image data is corrupt';
  if (bytes.length > LIMITS.maxAssetBytes) return 'image is larger than 5 MB';
  const info = sniffImage(bytes);
  if (!info) return 'image data is not a supported image';
  if (info.mime !== a.mime) return 'image type does not match its contents';
  if (
    info.width === 0 ||
    info.height === 0 ||
    info.width > MAX_DIMENSION ||
    info.height > MAX_DIMENSION ||
    info.width * info.height > MAX_PIXELS
  )
    return 'image dimensions are too large';
  return null;
}

export type ValidationResult = { ok: true; stack: Stack } | { ok: false; error: string };

/** Internal locations in the user's vocabulary (JSON keys are unchanged). Mirrors model.rs. */
export function humanizeLocation(at: string): string {
  if (at === 'stack') return 'garden';
  return at
    .replace(/^cards/, 'pages')
    .replace(/^variables/, 'variables')
    .replace(/^assets/, 'images')
    .replace(/^media/, 'media')
    .replace(/^name$/, 'garden name');
}

function formatZodError(e: z.ZodError): string {
  const issue = e.issues[0];
  if (!issue) return 'invalid garden';
  const path = issue.path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${String(p)}`)).join('');
  return `${humanizeLocation(path.replace(/^\./, '') || 'stack')}: ${issue.message}`.slice(0, 200);
}

export const MAX_JSON_DEPTH = 64;

/**
 * Pre-scan raw parsed JSON before schema validation: rejects forbidden keys
 * anywhere (JSON.parse creates own `__proto__` properties that a later object
 * copy would silently drop or turn into a prototype) and nesting deeper than
 * MAX_JSON_DEPTH. Iterative, so hostile nesting cannot overflow the stack.
 */
export function scanRawJson(input: unknown): string | null {
  const stack: [unknown, number][] = [[input, 0]];
  while (stack.length) {
    const [v, depth] = stack.pop() as [unknown, number];
    if (v === null || typeof v !== 'object') continue;
    if (depth >= MAX_JSON_DEPTH) return 'data is nested too deeply';
    if (Array.isArray(v)) {
      for (const x of v) stack.push([x, depth + 1]);
      continue;
    }
    for (const k of Object.keys(v)) {
      if (isForbidden(k)) return `forbidden key "${k}"`;
      stack.push([(v as Record<string, unknown>)[k], depth + 1]);
    }
  }
  return null;
}

/**
 * File-format versions. Version 2 (written now) stores pages under `pages`
 * and the page-jump action as `goToPage`; version 1 used `cards` / `goToCard`.
 * Internally the app keeps the version-1 names, so both are mapped here.
 */
function renameDeep(v: unknown, key: [string, string], type: [string, string], top = true): unknown {
  if (Array.isArray(v)) return v.map((x) => renameDeep(x, key, type, false));
  if (v === null || typeof v !== 'object') return v;
  const o = v as Record<string, unknown>;
  // Only real page-jump actions are renamed (they have target + transition),
  // and only the top-level pages key; variables called "pages" or "type" stay as they are.
  const isJump = o.type === type[0] && 'target' in o && 'transition' in o;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) {
    const name = top && k === key[0] ? key[1] : k;
    out[name] = k === 'type' && isJump ? type[1] : renameDeep(x, key, type, false);
  }
  return out;
}

/** Wire JSON (version 1 or 2) -> internal shape. Returns an error string for a file with both key spellings. */
export function fromWire(raw: unknown): unknown {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const has = (k: string) => Object.prototype.hasOwnProperty.call(raw, k);
  if (has('pages') && has('cards')) return { __conflict: true };
  if (!has('pages')) return renameDeep(raw, ['', ''], ['goToPage', 'goToCard']);
  return renameDeep(raw, ['pages', 'cards'], ['goToPage', 'goToCard']);
}

/** Internal shape -> version-2 wire JSON (keys as written to disk). */
export function toWire(stack: unknown): unknown {
  return renameDeep(stack, ['cards', 'pages'], ['goToCard', 'goToPage']);
}

/** Full validation of an untrusted value as a Stack (schema + cross-field checks). */
export function validateStack(input: unknown): ValidationResult {
  const rawProblem = scanRawJson(input);
  if (rawProblem) return { ok: false, error: `garden: ${rawProblem}` };
  const normalized = fromWire(input);
  if (normalized && typeof normalized === 'object' && '__conflict' in normalized)
    return { ok: false, error: 'garden: a garden can’t contain both “pages” and the older “cards” key' };
  const parsed = StackSchema.safeParse(normalized);
  if (!parsed.success) return { ok: false, error: formatZodError(parsed.error) };
  const s = parsed.data;
  const cardIds = new Set<string>();
  for (const [ci, card] of s.cards.entries()) {
    if (cardIds.has(card.id)) return { ok: false, error: `pages[${ci}]: duplicate page id` };
    cardIds.add(card.id);
    const elIds = new Set<string>();
    if (actionDepth(card.onOpen, 1) > LIMITS.maxActionDepth)
      return { ok: false, error: `pages[${ci}]: actions are nested too deeply` };
    for (const [ei, el] of card.elements.entries()) {
      if (elIds.has(el.id)) return { ok: false, error: `pages[${ci}].elements[${ei}]: duplicate element id` };
      elIds.add(el.id);
      if (
        actionDepth(el.events.onClick, 1) > LIMITS.maxActionDepth ||
        actionDepth(el.events.onChange, 1) > LIMITS.maxActionDepth
      )
        return { ok: false, error: `pages[${ci}].elements[${ei}]: actions are nested too deeply` };
    }
  }
  const mediaTotal = Object.values(s.media ?? {}).reduce((t, m) => t + m.size, 0);
  if (mediaTotal > LIMITS.maxPackageBytes) return { ok: false, error: 'media: media add up to more than 2 GB' };
  for (const a of Object.values(s.assets)) {
    const problem = checkAsset(a);
    if (problem) return { ok: false, error: `images: ${problem}` };
  }
  return { ok: true, stack: s };
}

/**
 * Parse JSON text into a validated Stack. Rejects input larger than the file
 * cap before parsing. `JSON.parse` itself never pollutes prototypes; the
 * strict schema and null-prototype records keep `__proto__` keys inert.
 */
export function parseStackJson(text: string): ValidationResult {
  if (text.length > LIMITS.maxStackFileBytes) return { ok: false, error: 'file is larger than 50 MB' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'not a valid ThreadGardenX file (malformed JSON)' };
  }
  return validateStack(raw);
}
