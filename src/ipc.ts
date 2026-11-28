/** Typed, validated wrappers around Tauri `invoke` and events. */
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { COMMANDS, EVENTS, ImportedMediaSchema, MenuCommandSchema, type CommandArgs, type CommandName, type CommandResult, type ImportedMedia, type MenuCommand } from './shared/ipc';

export class IpcError extends Error {}

/** Invoke a command and validate its response. Errors are safe strings from Rust. */
export async function call<C extends CommandName>(cmd: C, args: CommandArgs[C]): Promise<CommandResult<C>> {
  let raw: unknown;
  try {
    raw = await invoke(cmd, args as Record<string, unknown>);
  } catch (e) {
    throw new IpcError(typeof e === 'string' ? e.slice(0, 400) : 'Something went wrong.');
  }
  const parsed = COMMANDS[cmd].safeParse(raw ?? null);
  if (!parsed.success) throw new IpcError('The app returned an unexpected response.');
  return parsed.data as CommandResult<C>;
}

/**
 * Send dropped media bytes to Rust as a raw IPC body (not JSON/base64).
 * The file name travels URL-encoded in a header.
 */
export async function importMediaBytes(bytes: Uint8Array, name: string): Promise<ImportedMedia> {
  let raw: unknown;
  try {
    raw = await invoke('media_import_bytes', bytes, { headers: { 'x-tgx-name': encodeURIComponent(name.slice(0, 200)) } });
  } catch (e) {
    throw new IpcError(typeof e === 'string' ? e.slice(0, 400) : 'Something went wrong.');
  }
  const parsed = ImportedMediaSchema.safeParse(raw);
  if (!parsed.success) throw new IpcError('The app returned an unexpected response.');
  return parsed.data;
}

export function onMenu(handler: (cmd: MenuCommand) => void): Promise<UnlistenFn> {
  return listen<unknown>(EVENTS.menu, (e) => {
    const parsed = MenuCommandSchema.safeParse(e.payload);
    if (parsed.success) handler(parsed.data);
  });
}

export function onOpenPending(handler: () => void): Promise<UnlistenFn> {
  return listen(EVENTS.openPending, () => handler());
}

/** True when running inside the Tauri shell (vs. a plain browser / tests). */
export const inTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
