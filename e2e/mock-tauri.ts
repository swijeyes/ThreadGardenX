import type { Page } from '@playwright/test';

export interface MockOptions {
  /** What `stack_open` returns: a stack JSON object, or an error string to reject with. */
  openResult?: unknown;
  openError?: string;
}

/**
 * Install a fake `window.__TAURI_INTERNALS__` before the app loads. Calls are
 * recorded in `window.__calls`; `window.__emit(event, payload)` fires events.
 */
export async function mockTauri(page: Page, opts: MockOptions = {}) {
  await page.addInitScript((o: MockOptions) => {
    const w = window as unknown as Record<string, unknown>;
    const calls: { cmd: string; args: unknown }[] = [];
    const listeners = new Map<string, number[]>();
    const callbacks = new Map<number, (p: unknown) => void>();
    let seq = 1;
    w.__calls = calls;
    w.__emit = (event: string, payload: unknown) => {
      for (const id of listeners.get(event) ?? []) callbacks.get(id)?.({ event, id, payload });
    };
    const unregister = (event: string, id: number) => listeners.set(event, (listeners.get(event) ?? []).filter((x) => x !== id));
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: unregister };
    w.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
      transformCallback: (cb: (p: unknown) => void) => {
        const id = seq++;
        callbacks.set(id, cb);
        return id;
      },
      unregisterCallback: (id: number) => callbacks.delete(id),
      convertFileSrc: (p: string) => p,
      invoke: async (cmd: string, args: Record<string, unknown>) => {
        calls.push({ cmd, args });
        switch (cmd) {
          case 'plugin:event|listen': {
            const list = listeners.get(args.event as string) ?? [];
            list.push(args.handler as number);
            listeners.set(args.event as string, list);
            return args.handler;
          }
          case 'plugin:event|unlisten':
            unregister(args.event as string, args.eventId as number);
            return null;
          case 'settings_get':
            return { theme: 'light', layout: 'classic', buttonStyle: 'native', controlSize: 'compact' };
          case 'settings_set':
            return args.settings;
          case 'recovery_check':
          case 'stack_open_pending':
          case 'recovery_clear':
          case 'recovery_save':
          case 'doc_set_state':
            return null;
          case 'recent_list':
            return [];
          case 'stack_open':
            if (o.openError) throw o.openError;
            return o.openResult ? { stack: o.openResult, displayName: 'Opened' } : null;
          case 'stack_save':
          case 'stack_save_as':
            return { displayName: 'Saved Stack' };
          case 'url_open':
            return true;
          case 'media_import':
            return { id: 'med-test1', mime: 'video/mp4', kind: 'video', name: 'Clip.mp4', size: 123456 };
          default:
            throw `unmocked command ${cmd}`;
        }
      },
    };
  }, opts);
}

export const calls = (page: Page) => page.evaluate(() => (window as unknown as { __calls: { cmd: string; args: unknown }[] }).__calls);
export const emitMenu = (page: Page, id: string) => page.evaluate((i) => (window as unknown as { __emit: (e: string, p: unknown) => void }).__emit('menu', i), id);
