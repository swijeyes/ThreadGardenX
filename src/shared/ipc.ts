/**
 * IPC contract between the web view and the Rust process. See docs/IPC.md.
 *
 * - Command names are snake_case and each is individually permitted in
 *   src-tauri/capabilities/main.json.
 * - The web view never sends or receives file paths.
 * - Every response is validated with the Zod schemas below (defense in depth).
 */
import { z } from 'zod';
import { LIMITS, MEDIA_MIMES, validateStack, type Stack } from './schema';

export const ThemeSchema = z.enum(['light', 'dracula', 'midnight', 'dusk']);
export type Theme = z.infer<typeof ThemeSchema>;
export const LayoutSchema = z.enum(['classic', 'cardMap']);
export type Layout = z.infer<typeof LayoutSchema>;

export const ButtonStyleSchema = z.enum(['native', 'gel', 'glass']);
export type ButtonStyle = z.infer<typeof ButtonStyleSchema>;
export const ControlSizeSchema = z.enum(['compact', 'roomy', 'touch']);
export type ControlSize = z.infer<typeof ControlSizeSchema>;

export const SettingsSchema = z.strictObject({
  theme: ThemeSchema,
  layout: LayoutSchema,
  buttonStyle: ButtonStyleSchema.default('native'),
  controlSize: ControlSizeSchema.default('compact'),
});
export type Settings = z.infer<typeof SettingsSchema>;

const displayName = z.string().max(200);

/**
 * A stack coming from Rust gets the *full* TS validation (raw-key scan,
 * schema, duplicate ids, action depth, image magic bytes), not just the
 * schema: defense in depth.
 */
export const ValidatedStackSchema = z.unknown().transform((v, ctx): Stack => {
  const r = validateStack(v);
  if (!r.ok) {
    ctx.addIssue({ code: 'custom', message: r.error });
    return z.NEVER;
  }
  return r.stack;
});

export const OpenedStackSchema = z.strictObject({ stack: ValidatedStackSchema, displayName });
export type OpenedStack = z.infer<typeof OpenedStackSchema>;

export const SavedInfoSchema = z.strictObject({ displayName });
export type SavedInfo = z.infer<typeof SavedInfoSchema>;

export const RecentEntrySchema = z.strictObject({ id: z.string().regex(/^r\d{1,2}$/), displayName });
export type RecentEntry = z.infer<typeof RecentEntrySchema>;

export const ImportedMediaSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  mime: z.enum(MEDIA_MIMES),
  kind: z.enum(['audio', 'video']),
  name: z.string().min(1).max(200),
  size: z.number().int().min(0).max(LIMITS.maxMediaBytes),
});
export type ImportedMedia = z.infer<typeof ImportedMediaSchema>;

export const RecoveryInfoSchema = z.strictObject({ stack: ValidatedStackSchema, displayName, savedAt: z.string().max(40) });
export type RecoveryInfo = z.infer<typeof RecoveryInfoSchema>;

/** Command name -> [args type, response schema]. */
export const COMMANDS = {
  stack_new: OpenedStackSchema.nullable(),
  stack_open: OpenedStackSchema.nullable(),
  stack_open_recent: OpenedStackSchema.nullable(),
  stack_open_pending: OpenedStackSchema.nullable(),
  stack_save: SavedInfoSchema.nullable(),
  stack_save_as: SavedInfoSchema.nullable(),
  recent_list: z.array(RecentEntrySchema).max(10),
  recovery_check: RecoveryInfoSchema.nullable(),
  recovery_save: z.null(),
  recovery_clear: z.null(),
  settings_get: SettingsSchema.nullable(),
  settings_set: SettingsSchema,
  url_open: z.boolean(),
  doc_set_state: z.null(),
  media_import: ImportedMediaSchema.nullable(),
} as const;

export type CommandName = keyof typeof COMMANDS;

export interface CommandArgs {
  stack_new: Record<string, never>;
  stack_open: Record<string, never>;
  stack_open_recent: { id: string };
  stack_open_pending: Record<string, never>;
  stack_save: { stack: Stack };
  stack_save_as: { stack: Stack };
  recent_list: Record<string, never>;
  recovery_check: Record<string, never>;
  recovery_save: { stack: Stack };
  recovery_clear: Record<string, never>;
  settings_get: Record<string, never>;
  settings_set: { settings: Settings };
  url_open: { url: string };
  doc_set_state: { args: { dirty: boolean } };
  media_import: Record<string, never>;
}

export type CommandResult<C extends CommandName> = z.infer<(typeof COMMANDS)[C]>;

/** Events emitted by Rust to the main window. */
export const EVENTS = {
  menu: 'menu',
  openPending: 'open-pending',
} as const;

export const MenuCommandSchema = z.enum([
  'file.new',
  'file.open',
  'file.openRecent',
  'file.save',
  'file.saveAs',
  'edit.undo',
  'edit.redo',
  'edit.duplicate',
  'edit.delete',
  'view.layout.classic',
  'view.layout.cardMap',
  'view.run',
  'view.settings',
  'stack.newCard',
  'stack.duplicateCard',
  'stack.deleteCard',
  'stack.nextCard',
  'stack.prevCard',
  'stack.firstCard',
  'stack.lastCard',
  'stack.addMedia',
  'stack.addClipart',
]);
export type MenuCommand = z.infer<typeof MenuCommandSchema>;
