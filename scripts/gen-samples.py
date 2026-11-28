"""Generate the sample gardens in samples/. Run: python3 scripts/gen-samples.py"""
import base64, json, math, os, struct, zlib

ROOT = os.path.join(os.path.dirname(__file__), '..', 'samples')
os.makedirs(ROOT, exist_ok=True)


def png(w, h, pixel):
    raw = b''.join(b'\x00' + b''.join(bytes(pixel(x, y)) for x in range(w)) for y in range(h))
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')


def lemon(x, y):
    cx, cy = 80, 64
    dx, dy = (x - cx) / 62, (y - cy) / 44
    d = dx * dx + dy * dy
    if d <= 1:
        shade = int(30 * (dx + dy))
        return (min(255, max(0, 250 - shade)), min(255, max(0, 214 - shade)), 40, 255)
    leaf = ((x - 128) / 18) ** 2 + ((y - 22) / 9) ** 2
    if leaf <= 1:
        return (70, 150, 60, 255)
    return (0, 0, 0, 0)


def tart(x, y):
    cx, cy, r = 80, 70, 58
    d = math.hypot(x - cx, (y - cy) * 1.6)
    if d <= r - 8:
        return (247, 220, 90, 255)
    if d <= r:
        return (205, 150, 80, 255)
    return (0, 0, 0, 0)


def asset(b):
    return {'mime': 'image/png', 'bytesBase64': base64.b64encode(b).decode()}


S = lambda n=16, **kw: {'fontSize': n, **kw}


def el(i, t, x, y, w, h, props, z=1, visible=True, **events):
    return {'id': i, 'type': t, 'x': x, 'y': y, 'w': w, 'h': h, 'z': z, 'visible': visible, 'props': props, 'events': events}


def text(i, x, y, w, h, t, size=16, align='left', bold=False, visible=True, **kw):
    return el(i, 'text', x, y, w, h, {'text': t, 'align': align, 'bold': bold, 'style': S(size, **kw)}, visible=visible)


def button(i, x, y, w, h, label, actions, variant='primary', size=16):
    return el(i, 'button', x, y, w, h, {'label': label, 'variant': variant, 'style': S(size)}, onClick=actions)


go = lambda target, transition='slideLeft': {'type': 'goToCard', 'target': target, 'transition': transition}
setv = lambda target, expr, kind='variable': {'type': 'setValue', 'targetKind': kind, 'target': target, 'expr': expr}
showhide = lambda e, mode: {'type': 'showHide', 'elementId': e, 'mode': mode}


def stack(sid, name, cards, variables=None, assets=None):
    return {'schemaVersion': 1, 'id': sid, 'name': name, 'createdAt': '2026-11-27T00:00:00Z', 'updatedAt': '2026-11-27T00:00:00Z',
            'cards': cards, 'variables': variables or {}, 'assets': assets or {}}


def card(i, name, elements, bg=None, on_open=None, pos=None):
    c = {'id': i, 'name': name, 'background': {'color': bg} if bg else {}, 'elements': elements}
    if on_open:
        c['onOpen'] = on_open
    if pos:
        c['mapPos'] = {'x': pos[0], 'y': pos[1]}
    return c


# 1. Recipe Box: the Lemon Tart card from the mockup
recipe = stack('sample-recipe-box', 'Recipe Box', [
    card('home', 'Recipes', [
        text('title', 32, 28, 576, 50, 'Recipe Box', 32, bold=True),
        text('sub', 32, 80, 576, 30, 'Pick a recipe to start baking.', 16, textColor='muted'),
        el('pic', 'image', 400, 130, 200, 160, {'assetId': 'lemon', 'alt': 'A lemon', 'fit': 'contain'}),
        button('to-tart', 32, 140, 220, 48, 'Lemon Tart →', [go('tart')]),
        button('to-about', 32, 200, 220, 48, 'About this garden', [go('about', 'fade')], 'secondary'),
    ], pos=(40, 40)),
    card('tart', 'Lemon Tart', [
        text('t-title', 32, 24, 360, 48, 'Lemon Tart', 30, bold=True),
        el('t-pic', 'image', 420, 24, 180, 140, {'assetId': 'tart', 'alt': 'A lemon tart', 'fit': 'contain'}),
        text('t-serves', 32, 76, 360, 28, 'Serves {{servings}}', 16, textColor='muted'),
        el('t-field', 'field', 32, 112, 140, 44, {'placeholder': 'Servings', 'value': '', 'multiline': False, 'variable': 'servings', 'style': S(16)}),
        text('t-ingredients', 32, 172, 280, 170,
             'Ingredients\n• 1 sweet pastry case\n• 4 lemons (zest + juice)\n• 4 eggs\n• 150 g sugar\n• 150 ml double cream', 15),
        button('t-method-btn', 330, 180, 160, 44, 'Show method', [showhide('t-method', 'toggle')], 'secondary'),
        text('t-method', 330, 232, 280, 130,
             '1. Whisk eggs and sugar.\n2. Stir in zest, juice, cream.\n3. Pour into the case.\n4. Bake 30 min at 150 °C.', 14, visible=False, fill='panel'),
        button('t-back', 32, 360, 120, 44, '← Back', [go('back', 'slideRight')], 'plain'),
    ], bg='surface', pos=(300, 40)),
    card('about', 'About', [
        text('a-title', 32, 32, 576, 44, 'About', 28, bold=True),
        text('a-body', 32, 90, 576, 120, 'This sample shows images, a field bound to a variable ({{servings}} servings), show/hide, and page links. Open the Garden Map (View > Layout) to see how the pages connect.', 16),
        el('a-link', 'hotspot', 32, 230, 260, 40, {'label': 'Learn about lemon tarts on Wikipedia', 'showOutline': True},
           onClick=[{'type': 'openUrl', 'url': 'https://en.wikipedia.org/wiki/Lemon_tart'}]),
        text('a-link-label', 40, 236, 250, 30, 'Lemon tart on Wikipedia ↗', 15, textColor='accent'),
        button('a-home', 32, 350, 120, 44, '← Home', [go('home', 'slideRight')], 'secondary'),
    ], pos=(40, 230)),
], {'servings': '8'}, {'lemon': asset(png(160, 128, lemon)), 'tart': asset(png(160, 140, tart))})

# 2. Counter Tour: four linked cards, a counter variable and show/hide
c = lambda i, n, extra, pos: card(i, n, [
    text(f'{i}-title', 32, 28, 576, 44, n, 28, bold=True),
    text(f'{i}-count', 32, 84, 576, 32, 'Count is {{count}}', 18),
    button(f'{i}-prev', 32, 350, 140, 44, '← Previous', [go('prev', 'slideRight')], 'secondary'),
    button(f'{i}-next', 468, 350, 140, 44, 'Next →', [go('next')]),
] + extra, pos=pos)
counter = stack('sample-counter-tour', 'Counter Tour', [
    c('one', 'Page One', [
        button('inc', 32, 140, 160, 48, 'Add one', [setv('count', 'count + 1')]),
        button('reset', 210, 140, 160, 48, 'Reset', [setv('count', '0')], 'secondary'),
    ], (40, 40)),
    c('two', 'Page Two', [
        button('peek', 32, 140, 200, 48, 'Show the secret', [showhide('secret', 'toggle')]),
        text('secret', 32, 200, 400, 60, 'The secret is: pages remember nothing; variables do.', 18, visible=False, fill='panel'),
    ], (280, 40)),
    c('three', 'Page Three', [
        text('note', 32, 140, 576, 60, 'Opening this page adds 10 to the counter (an "on open" action).', 16),
    ], (280, 220)),
    c('four', 'Page Four', [
        button('check', 32, 140, 240, 48, 'Is the count big?', [{'type': 'runIf', 'expr': 'count >= 10', 'then': [setv('verdict', '"Yes, " + count + " is big!"', 'element')], 'else': [setv('verdict', 'concat("Not yet: ", count, " < 10")', 'element')]}]),
        text('verdict', 32, 200, 576, 40, '', 18, bold=True),
        button('home', 300, 140, 180, 48, 'Back to Page One', [go('one', 'fade')], 'secondary'),
    ], (40, 220)),
], {'count': 0})
counter['cards'][2]['onOpen'] = [setv('count', 'count + 10')]

# 3. Tiny Quiz: runIf, score and a list
quiz = stack('sample-tiny-quiz', 'Tiny Quiz', [
    card('q-start', 'Start', [
        text('qs-title', 32, 40, 576, 50, 'Tiny Quiz', 34, 'center', True),
        text('qs-sub', 32, 100, 576, 30, 'Two questions. No pressure.', 16, 'center', textColor='muted'),
        button('qs-go', 245, 180, 150, 48, 'Start', [setv('score', '0'), go('q1')]),
    ], bg='panel'),
    card('q1', 'Question 1', [
        text('q1-q', 32, 32, 576, 40, 'Which planet is known as the Red Planet?', 20, bold=True),
        el('q1-list', 'list', 32, 90, 260, 140, {'items': ['Venus', 'Mars', 'Jupiter'], 'variable': 'a1', 'style': S(16)},
           onChange=[{'type': 'runIf', 'expr': 'a1 == "Mars"', 'then': [setv('score', 'score + 1'), setv('q1-fb', '"Correct!"', 'element')], 'else': [setv('q1-fb', '"Not quite — it is Mars."', 'element')]}]),
        text('q1-fb', 320, 90, 288, 40, '', 18, bold=True),
        button('q1-next', 468, 350, 140, 44, 'Next →', [go('q2')]),
    ]),
    card('q2', 'Question 2', [
        text('q2-q', 32, 32, 576, 40, 'What is 6 × 7?', 20, bold=True),
        el('q2-field', 'field', 32, 90, 160, 44, {'placeholder': 'Answer', 'value': '', 'multiline': False, 'variable': 'a2', 'style': S(18)}),
        button('q2-check', 210, 90, 120, 44, 'Check', [{'type': 'runIf', 'expr': 'a2 == "42"', 'then': [setv('score', 'score + 1'), go('q-end', 'fade')], 'else': [setv('q2-fb', '"Try again"', 'element')]}]),
        text('q2-fb', 350, 96, 258, 40, '', 18, bold=True),
        button('q2-skip', 468, 350, 140, 44, 'Skip →', [go('q-end', 'fade')], 'secondary'),
    ]),
    card('q-end', 'Score', [
        text('qe-score', 32, 120, 576, 60, 'You scored {{score}} out of 2', 28, 'center', True),
        button('qe-again', 245, 220, 150, 48, 'Play again', [go('q-start', 'slideRight')]),
    ], bg='panel'),
], {'score': 0, 'a1': '', 'a2': ''})

def to_v2(stack):
    """File format version 2: pages under `pages`, page jumps as `goToPage`."""
    def acts(lst):
        return [dict(a, type='goToPage') if a.get('type') == 'goToCard' else
                (dict(a, then=acts(a['then']), **({'else': acts(a['else'])} if 'else' in a else {})) if a.get('type') == 'runIf' else a)
                for a in lst]
    out = {k: v for k, v in stack.items() if k != 'cards'}
    out['schemaVersion'] = 2
    pages = []
    for c in stack['cards']:
        c = dict(c)
        if 'onOpen' in c: c['onOpen'] = acts(c['onOpen'])
        c['elements'] = [dict(e, events={k: acts(v) for k, v in e['events'].items()}) for e in c['elements']]
        pages.append(c)
    out['pages'] = pages
    return out

for name, s in [('recipe-box', recipe), ('counter-tour', counter), ('tiny-quiz', quiz)]:
    with open(os.path.join(ROOT, f'{name}.threadgardenx'), 'w') as f:
        json.dump(to_v2(s), f, indent=2, ensure_ascii=False)
print('ok')
