"""Generate per-theme button-style tokens for src/theme/buttons.css.

Safari 15 (our WebKit baseline) has no color-mix(), so every shade is
precomputed here. The script fails if any text/background pair used by a
button falls below WCAG 4.5:1. Run: python3 scripts/gen-button-tokens.py
"""
import os, re, sys

THEMES = {
    'light':    dict(panel='#fbf9f4', surface='#ffffff', text='#1f1d1a', accent='#2f5bea', acc_text='#ffffff', select='#2f5bea', danger='#b42318', dark=False),
    'dracula':  dict(panel='#21222c', surface='#343746', text='#f8f8f2', accent='#bd93f9', acc_text='#282a36', select='#ff79c6', danger='#ff8f8f', dark=True),
    'midnight': dict(panel='#14151d', surface='#262836', text='#f1f1ec', accent='#ff79c6', acc_text='#1b1c26', select='#8be9fd', danger='#ff6e6e', dark=True),
    'dusk':     dict(panel='#25223a', surface='#3a3654', text='#f4f0ff', accent='#50fa7b', acc_text='#25223a', select='#ffb86c', danger='#ff8080', dark=True),
}

def rgb(h): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5))
def hexc(c): return '#%02x%02x%02x' % tuple(max(0, min(255, round(v))) for v in c)
def mix(a, b, t): A, B = rgb(a), rgb(b); return hexc(tuple(A[i] + (B[i] - A[i]) * t for i in range(3)))
def lum(h):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(v) for v in rgb(h))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
def contrast(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + 0.05) / (y + 0.05)
def over(fg, alpha, bg): return mix(bg, fg, alpha)
def rgba(h, a): r, g, b = rgb(h); return f'rgba({r}, {g}, {b}, {a})'


out, problems = [], []
for name, t in THEMES.items():
    d = t['dark']; s = t['surface']; a = t['accent']; at = t['acc_text']
    tok = {}
    # Native push buttons
    tok['face-top'] = mix(s, '#ffffff', 0.10) if d else '#ffffff'
    tok['face-bot'] = s if d else '#f5f5f5'
    tok['btn-edge'] = 'rgba(0, 0, 0, 0.45)' if d else 'rgba(0, 0, 0, 0.2)'
    tok['btn-lift'] = 'rgba(0, 0, 0, 0.3)' if d else 'rgba(0, 0, 0, 0.08)'
    tok['btn-hi'] = 'rgba(255, 255, 255, 0.1)' if d else 'rgba(255, 255, 255, 0.9)'
    tok['btn-track'] = 'rgba(255, 255, 255, 0.07)' if d else 'rgba(0, 0, 0, 0.06)'
    tok['btn-hover'] = 'rgba(255, 255, 255, 0.08)' if d else 'rgba(0, 0, 0, 0.06)'
    # Primary: the accent, shading slightly darker toward the bottom.
    lighten = lambda c, k: mix(c, '#ffffff', k)
    darken = lambda c, k: mix(c, '#000000', k)
    tok['acc-top'] = a
    tok['acc-bot'] = darken(a, 0.08)
    tok['acc-edge'] = darken(a, 0.3)
    # Gel: split gloss. The highlight is as light as accent-text contrast allows.
    for step in (0.30, 0.25, 0.2, 0.15, 0.1, 0.05, 0.0):
        if contrast(lighten(a, step), at) >= 4.5: break
    tok['acc-gel1'] = lighten(a, step)
    tok['acc-gel2'] = lighten(a, step / 2)
    tok['acc-gel3'] = darken(a, 0.06)
    tok['acc-gel4'] = lighten(a, step / 3)
    if d:
        tok['gel1'] = mix(s, '#ffffff', 0.16); tok['gel2'] = mix(s, '#ffffff', 0.08)
        tok['gel3'] = s; tok['gel4'] = mix(s, '#ffffff', 0.05); tok['gel-edge'] = mix(s, '#000000', 0.45)
    else:
        tok['gel1'] = '#ffffff'; tok['gel2'] = '#eeeeee'; tok['gel3'] = '#e1e1e1'; tok['gel4'] = '#f6f6f6'; tok['gel-edge'] = '#8c8c8c'
    # Glass
    glass_a = 0.10 if d else 0.55
    tok['glass'] = rgba('#ffffff', glass_a)
    tok['glass-edge'] = rgba('#ffffff', 0.18 if d else 0.75)
    tok['acc-glass'] = rgba(a, 0.9)
    tok['glow-a'] = rgba(a, 0.22 if d else 0.16)
    tok['glow-b'] = rgba(t['select'], 0.14 if d else 0.10)

    glass_bg = over('#ffffff', glass_a, t['panel'])
    # Danger text on buttons: shift the theme's danger colour away from the
    # button faces just far enough to stay readable on all of them.
    faces = [tok['face-top'], tok['face-bot'], tok['gel1'], tok['gel3'], glass_bg]
    target = '#ffffff' if d else '#000000'
    bd = t['danger']
    for i in range(0, 61):
        bd = mix(t['danger'], target, i / 100)
        if all(contrast(bd, f) >= 4.5 for f in faces): break
    tok['btn-danger'] = bd

    # ---- contrast checks -------------------------------------------------
    pairs = [('text', t['text'], k, tok[k]) for k in ('face-top', 'face-bot', 'gel1', 'gel2', 'gel3', 'gel4')]
    pairs += [('text', t['text'], 'glass', glass_bg)]
    pairs += [('btn-danger', tok['btn-danger'], k, tok[k]) for k in ('face-top', 'face-bot', 'gel1', 'gel2', 'gel3', 'gel4')]
    pairs += [('btn-danger', tok['btn-danger'], 'glass', glass_bg)]
    pairs += [('accent-text', at, k, tok[k]) for k in ('acc-top', 'acc-bot', 'acc-gel1', 'acc-gel2', 'acc-gel3', 'acc-gel4')]
    pairs += [('accent-text', at, 'acc-glass', over(a, 0.9, t['panel']))]
    for fn, fc, bn, bc in pairs:
        r = contrast(fc, bc)
        if r < 4.5:
            problems.append(f'{name}: {fn} on {bn} = {r:.2f}')
    sel = ":root,\n:root[data-theme='light']" if name == 'light' else f":root[data-theme='{name}']"
    body = '\n'.join(f'  --{k}: {v};' for k, v in tok.items())
    out.append(f'{sel} {{\n{body}\n}}')

if problems:
    print('CONTRAST FAILURES:\n' + '\n'.join(problems)); sys.exit(1)
header = '/* Button-style tokens per theme. GENERATED by scripts/gen-button-tokens.py — do not edit by hand. */\n'
path = os.path.join(os.path.dirname(__file__), '..', 'src', 'theme', 'button-tokens.css')
open(path, 'w').write(header + '\n\n'.join(out) + '\n')
print('wrote', os.path.relpath(path))
