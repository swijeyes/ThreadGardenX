import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { MenuCommand, RecoveryInfo, Settings } from './shared/ipc';
import { AssetSchema, checkAsset, ElementSchema, isValidId, scanRawJson, validateStack, type Element, type Stack } from './shared/schema';
import { call, inTauri, IpcError, onMenu, onOpenPending } from './ipc';
import { pruneMedia } from './media';
import { nowIso, genId } from './state/factory';
import { currentCard, isDirty, useStore } from './state/store';
import { TopBar } from './components/TopBar';
import { Palette, importMedia } from './components/Palette';
import { CardCanvas } from './components/CardCanvas';
import { Inspector } from './components/Inspector';
import { CardStrip } from './components/CardStrip';
import { CardList } from './components/CardList';
import { CardGraph } from './components/CardGraph';
import { RunView } from './components/RunView';
import { SettingsDialog } from './components/SettingsDialog';
import { RecentDialog } from './components/RecentDialog';
import { Modal } from './components/Modal';
import { ClipartDialog } from './components/ClipartDialog';
import { Toasts } from './components/Toasts';

const AUTOSAVE_MS = 30_000;
const CLIP_PREFIX = 'threadgardenx-elements:v1\n';
const MAX_CLIP_CHARS = 30 * 1024 * 1024;

const ClipSchema = z.strictObject({
  elements: z.array(ElementSchema).min(1).max(200),
  assets: z.record(z.string().refine(isValidId), AssetSchema),
});

const isEditable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

function errorText(e: unknown): string {
  return e instanceof IpcError ? e.message : 'Something went wrong.';
}

export function App() {
  const theme = useStore((s) => s.theme);
  const layout = useStore((s) => s.layout);
  const buttonStyle = useStore((s) => s.buttonStyle);
  const controlSize = useStore((s) => s.controlSize);
  const mode = useStore((s) => s.mode);
  const dialog = useStore((s) => s.dialog);
  const dirty = useStore(isDirty);
  const [booted, setBooted] = useState(false);
  const [recovery, setRecovery] = useState<RecoveryInfo | null>(null);
  const lastRecovery = useRef<Stack | null>(null);
  const busy = useRef(false);

  const s = useStore.getState;

  // ---- theme ----------------------------------------------------------
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.buttons = buttonStyle;
    root.dataset.size = controlSize;
  }, [theme, buttonStyle, controlSize]);

  // ---- file operations -----------------------------------------------
  const guarded = useCallback(async (fn: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await fn();
    } catch (e) {
      s().toast('error', errorText(e));
    } finally {
      busy.current = false;
    }
  }, [s]);

  const afterLoad = useCallback(() => {
    lastRecovery.current = null;
    if (inTauri()) void call('recovery_clear', {}).catch(() => undefined);
  }, []);

  const newStack = useCallback(() => guarded(async () => {
    const r = await call('stack_new', {});
    if (r) {
      s().loadStack(r.stack, r.displayName);
      afterLoad();
    }
  }), [guarded, s, afterLoad]);

  const openStack = useCallback(() => guarded(async () => {
    const r = await call('stack_open', {});
    if (r) {
      s().loadStack(r.stack, r.displayName);
      afterLoad();
      s().toast('info', `Opened ${r.displayName}`);
    }
  }), [guarded, s, afterLoad]);

  const openPending = useCallback(() => guarded(async () => {
    const r = await call('stack_open_pending', {});
    if (r) {
      s().loadStack(r.stack, r.displayName);
      afterLoad();
    }
  }), [guarded, s, afterLoad]);

  const openRecent = useCallback((id: string) => guarded(async () => {
    s().setDialog(null);
    const r = await call('stack_open_recent', { id });
    if (r) {
      s().loadStack(r.stack, r.displayName);
      afterLoad();
    }
  }), [guarded, s, afterLoad]);

  const save = useCallback((as: boolean) => guarded(async () => {
    const stack = s().stack;
    // Media no element uses any more are left out of the saved garden.
    const outgoing = pruneMedia({ ...stack, updatedAt: nowIso() });
    const v = validateStack(outgoing);
    if (!v.ok) {
      s().toast('error', `Cannot save: ${v.error}`);
      return;
    }
    const r = await call(as ? 'stack_save_as' : 'stack_save', { stack: outgoing });
    if (r) {
      s().markSaved(stack, r.displayName);
      lastRecovery.current = null;
      s().toast('info', `Saved ${r.displayName}`);
    }
  }), [guarded, s]);

  // ---- settings --------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const prefersDark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
      const fallback: Settings = { theme: prefersDark ? 'dracula' : 'light', layout: 'classic', buttonStyle: 'native', controlSize: 'compact' };
      if (!inTauri()) {
        s().setTheme(fallback.theme);
        setBooted(true);
        return;
      }
      try {
        const settings = (await call('settings_get', {})) ?? (await call('settings_set', { settings: fallback }));
        if (cancelled) return;
        s().setTheme(settings.theme);
        s().setLayout(settings.layout);
        s().setButtonStyle(settings.buttonStyle);
        s().setControlSize(settings.controlSize);
        const rec = await call('recovery_check', {});
        if (rec) {
          setRecovery(rec);
          s().setDialog('recovery');
        }
      } catch (e) {
        s().toast('error', errorText(e));
      }
      if (!cancelled) setBooted(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [s]);

  // Persist theme/layout whenever they change after startup.
  useEffect(() => {
    if (!booted || !inTauri()) return;
    call('settings_set', { settings: { theme, layout, buttonStyle, controlSize } }).catch((e) => s().toast('error', errorText(e)));
  }, [booted, theme, layout, buttonStyle, controlSize, s]);

  // Files the OS asked us to open (double-click / argv / second instance).
  useEffect(() => {
    if (!booted || !inTauri() || dialog === 'recovery') return;
    void openPending();
    let un: (() => void) | undefined;
    onOpenPending(() => void openPending()).then((u) => (un = u), () => undefined);
    return () => un?.();
  }, [booted, dialog, openPending]);

  // ---- dirty state + autosave ------------------------------------------
  useEffect(() => {
    if (inTauri()) void call('doc_set_state', { args: { dirty } }).catch(() => undefined);
  }, [dirty]);

  useEffect(() => {
    if (!inTauri()) return;
    const t = window.setInterval(() => {
      const st = s();
      if (!isDirty(st) || st.stack === lastRecovery.current) return;
      const stack = st.stack;
      if (!validateStack(stack).ok) return;
      call('recovery_save', { stack }).then(() => (lastRecovery.current = stack), () => undefined);
    }, AUTOSAVE_MS);
    return () => window.clearInterval(t);
  }, [s]);

  // ---- menu ------------------------------------------------------------
  const handleMenu = useCallback(
    (cmd: MenuCommand) => {
      const st = s();
      if (st.mode === 'run') {
        if (cmd === 'view.run') st.setMode('edit');
        else if (cmd === 'stack.nextCard' || cmd === 'stack.prevCard')
          window.dispatchEvent(new CustomEvent('tgx-run-nav', { detail: cmd === 'stack.nextCard' ? 'next' : 'prev' }));
        return;
      }
      switch (cmd) {
        case 'file.new': return void newStack();
        case 'file.open': return void openStack();
        case 'file.openRecent': return st.setDialog('recent');
        case 'file.save': return void save(false);
        case 'file.saveAs': return void save(true);
        case 'edit.undo': return st.undo();
        case 'edit.redo': return st.redo();
        case 'edit.duplicate': return st.duplicateSelected();
        case 'edit.delete': return st.deleteSelected();
        case 'view.layout.classic': return st.setLayout('classic');
        case 'view.layout.cardMap': return st.setLayout('cardMap');
        case 'view.run': return st.setMode('run');
        case 'view.settings': return st.setDialog('settings');
        case 'stack.newCard': return st.newCard();
        case 'stack.duplicateCard': return st.duplicateCard();
        case 'stack.deleteCard': return st.deleteCard();
        case 'stack.nextCard': return st.goCard('next');
        case 'stack.prevCard': return st.goCard('prev');
        case 'stack.firstCard': return st.goCard('first');
        case 'stack.lastCard': return st.goCard('last');
        case 'stack.addMedia': return void importMedia();
        case 'stack.addClipart': return st.setDialog('clipart');
      }
    },
    [s, newStack, openStack, save],
  );

  useEffect(() => {
    if (!inTauri()) return;
    let un: (() => void) | undefined;
    let dead = false;
    onMenu(handleMenu).then((u) => (dead ? u() : (un = u)), () => undefined);
    return () => {
      dead = true;
      un?.();
    };
  }, [handleMenu]);

  // Keyboard fallback when there is no native menu (browser dev / tests).
  useEffect(() => {
    if (inTauri()) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      const map: Record<string, MenuCommand> = { z: e.shiftKey ? 'edit.redo' : 'edit.undo', y: 'edit.redo', s: e.shiftKey ? 'file.saveAs' : 'file.save', d: 'edit.duplicate', r: 'view.run', '1': 'view.layout.classic', '2': 'view.layout.cardMap' };
      const cmd = Object.prototype.hasOwnProperty.call(map, k) ? map[k] : undefined;
      if (!cmd || (isEditable(e.target) && (k === 'z' || k === 'y'))) return;
      e.preventDefault();
      handleMenu(cmd);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleMenu]);

  // ---- element clipboard (DOM copy/cut/paste, raised by the native Edit menu) ----
  useEffect(() => {
    const copy = (e: ClipboardEvent, cut: boolean) => {
      const st = s();
      if (st.mode !== 'edit' || isEditable(e.target) || !e.clipboardData) return;
      const el = currentCard(st).elements.find((x) => x.id === st.selectedId);
      if (!el) return;
      const assets: Record<string, Stack['assets'][string]> = {};
      if (el.type === 'image' && el.props.assetId && Object.prototype.hasOwnProperty.call(st.stack.assets, el.props.assetId)) {
        const a = st.stack.assets[el.props.assetId];
        if (a) assets[el.props.assetId] = a;
      }
      e.preventDefault();
      e.clipboardData.setData('text/plain', CLIP_PREFIX + JSON.stringify({ elements: [el], assets }));
      if (cut) st.deleteSelected();
    };
    const paste = (e: ClipboardEvent) => {
      const st = s();
      if (st.mode !== 'edit' || isEditable(e.target) || !e.clipboardData) return;
      const text = e.clipboardData.getData('text/plain');
      if (!text.startsWith(CLIP_PREFIX) || text.length > MAX_CLIP_CHARS) return;
      e.preventDefault();
      let parsed;
      try {
        const raw: unknown = JSON.parse(text.slice(CLIP_PREFIX.length));
        if (scanRawJson(raw)) return st.toast('error', 'The clipboard does not contain valid elements.');
        parsed = ClipSchema.safeParse(raw);
      } catch {
        return;
      }
      if (!parsed.success) return st.toast('error', 'The clipboard does not contain valid elements.');
      const idMap = new Map<string, string>();
      const newAssets: Record<string, Stack['assets'][string]> = {};
      for (const [id, a] of Object.entries(parsed.data.assets)) {
        if (checkAsset(a)) continue;
        const existing = Object.prototype.hasOwnProperty.call(st.stack.assets, id) ? st.stack.assets[id] : undefined;
        if (existing && existing.bytesBase64 === a.bytesBase64) continue;
        const nid = existing ? genId('img') : id;
        idMap.set(id, nid);
        newAssets[nid] = a;
      }
      if (Object.keys(newAssets).length) st.apply('Paste image', (x) => ({ ...x, assets: Object.assign(Object.create(null), x.assets, newAssets) }));
      const els = parsed.data.elements.map((el): Element =>
        el.type === 'image' && el.props.assetId && idMap.has(el.props.assetId) ? { ...el, props: { ...el.props, assetId: idMap.get(el.props.assetId) } } : el,
      );
      st.pasteElements(els);
    };
    const onCopy = (e: ClipboardEvent) => copy(e, false);
    const onCut = (e: ClipboardEvent) => copy(e, true);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', paste);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', paste);
    };
  }, [s]);

  // Files dropped outside the canvas must never navigate the web view
  // (the Rust navigation guard blocks it too; this is defense in depth).
  useEffect(() => {
    const block = (e: DragEvent) => {
      if (!e.defaultPrevented) e.preventDefault();
    };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);

  const exitRun = useCallback(() => s().setMode('edit'), [s]);

  return (
    <div className={`app layout-${layout}`}>
      <TopBar onRun={() => s().setMode('run')} onSettings={() => s().setDialog('settings')} />
      {layout === 'classic' ? (
        <main className="classic">
          <Palette />
          <div className="center">
            <CardCanvas />
            <CardStrip />
          </div>
          <Inspector />
        </main>
      ) : (
        <main className="cardmap">
          <CardList />
          <div className="center">
            <Palette orientation="horizontal" />
            <CardCanvas />
            <div className="cardmap-inspector">
              <Inspector />
            </div>
          </div>
          <CardGraph />
        </main>
      )}
      {mode === 'run' ? <RunView onExit={exitRun} /> : null}
      {dialog === 'settings' ? <SettingsDialog onSave={() => undefined} onClose={() => s().setDialog(null)} /> : null}
      {dialog === 'clipart' ? <ClipartDialog onClose={() => s().setDialog(null)} /> : null}
      {dialog === 'recent' ? (
        <RecentDialog load={() => call('recent_list', {})} onOpen={(id) => void openRecent(id)} onClose={() => s().setDialog(null)} />
      ) : null}
      {dialog === 'recovery' && recovery ? (
        <Modal
          title="Recover unsaved work?"
          onClose={() => s().setDialog(null)}
          footer={
            <>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void call('recovery_clear', {}).catch(() => undefined);
                  setRecovery(null);
                  s().setDialog(null);
                }}
              >
                Discard
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  s().loadStack(recovery.stack, `${recovery.displayName} (recovered)`, { dirty: true });
                  setRecovery(null);
                  s().setDialog(null);
                }}
              >
                Recover
              </button>
            </>
          }
        >
          <p>
            ThreadGardenX found unsaved changes to <strong>{recovery.displayName}</strong> from {recovery.savedAt.replace('T', ' ').replace('Z', ' UTC')}.
          </p>
          <p className="muted">Recovered work opens as a new, unsaved document.</p>
        </Modal>
      ) : null}
      <Toasts />
    </div>
  );
}
