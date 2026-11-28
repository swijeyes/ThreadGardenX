/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Vitest does not load CSS content, so read the file directly.
const css = readFileSync('src/theme/themes.css', 'utf8');

function parseThemes(source = css): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  const blockRe = /data-theme='(\w+)'\][^{]*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(source))) {
    const vars: Record<string, string> = {};
    for (const [, k, v] of (m[2] ?? '').matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[k as string] = v as string;
    out[m[1] as string] = vars;
  }
  return out;
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

const themes = parseThemes();

describe('theme contrast (WCAG 4.5:1)', () => {
  it('parsed all four themes', () => {
    expect(Object.keys(themes).sort()).toEqual(['dracula', 'dusk', 'light', 'midnight']);
  });
  for (const [name, t] of Object.entries(themes)) {
    it.each([
      ['text', 'bg'],
      ['text', 'panel'],
      ['text', 'surface'],
      ['muted', 'bg'],
      ['muted', 'panel'],
      ['muted', 'surface'],
      ['accent-text', 'accent'],
      ['link', 'surface'],
      ['danger', 'surface'],
    ])(`${name}: %s on %s`, (fg, bg) => {
      expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

const buttons = parseThemes(readFileSync('src/theme/button-tokens.css', 'utf8'));

describe('button-style contrast (WCAG 4.5:1)', () => {
  it('has tokens for all four themes', () => {
    expect(Object.keys(buttons).sort()).toEqual(['dracula', 'dusk', 'light', 'midnight']);
  });
  for (const [name, b] of Object.entries(buttons)) {
    const t = themes[name]!;
    const faces = ['face-top', 'face-bot', 'gel1', 'gel2', 'gel3', 'gel4'];
    it.each(faces)(`${name}: text and danger on %s`, (face) => {
      expect(ratio(t.text!, b[face]!)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(b['btn-danger']!, b[face]!)).toBeGreaterThanOrEqual(4.5);
    });
    it.each(['acc-top', 'acc-bot', 'acc-gel1', 'acc-gel2', 'acc-gel3', 'acc-gel4'])(`${name}: accent-text on %s`, (bg) => {
      expect(ratio(t['accent-text']!, b[bg]!)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
