import json, base64, copy, os, sys
root = sys.argv[1]
V = os.path.join(root, 'fixtures/valid'); I = os.path.join(root, 'fixtures/invalid')
PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
style = {"fontSize": 16}
def el(i, t, props, **kw):
    e = {"id": i, "type": t, "x": 20, "y": 20, "w": 200, "h": 40, "z": 0, "visible": True, "props": props, "events": {}}
    e.update(kw); return e
minimal = {"schemaVersion": 1, "id": "stk-min", "name": "Minimal", "createdAt": "2026-11-27T00:00:00Z",
  "updatedAt": "2026-11-27T00:00:00Z", "cards": [{"id": "c1", "name": "Card 1", "background": {}, "elements": []}],
  "variables": {}, "assets": {}}
full = {"schemaVersion": 1, "id": "stk-full", "name": "Every Feature", "createdAt": "2026-11-27T00:00:00Z",
  "updatedAt": "2026-11-27T01:00:00Z",
  "variables": {"count": 0, "name": "Ada", "done": False},
  "assets": {"img1": {"mime": "image/png", "bytesBase64": PNG}},
  "cards": [
    {"id": "c1", "name": "Home", "background": {"color": "surface"}, "mapPos": {"x": 10, "y": 20},
     "onOpen": [{"type": "setValue", "targetKind": "variable", "target": "count", "expr": "count + 1"}],
     "elements": [
       el("t1", "text", {"text": "Hello {{name}} — ünïcødé ✓", "align": "center", "bold": True, "style": {"fontSize": 24, "textColor": "#112233", "fill": "panel"}}),
       el("b1", "button", {"label": "Next", "variant": "primary", "style": style}, z=2,
          events={"onClick": [{"type": "goToCard", "target": "c2", "transition": "slideLeft"}]}),
       el("i1", "image", {"assetId": "img1", "alt": "A dot", "fit": "contain"}, z=1),
       el("f1", "field", {"placeholder": "Your name", "value": "", "multiline": False, "variable": "name", "style": style},
          events={"onChange": [{"type": "runIf", "expr": "length(name) > 3", "then": [{"type": "showHide", "elementId": "t1", "mode": "show"}], "else": [{"type": "showHide", "elementId": "t1", "mode": "hide"}]}]}),
       el("l1", "list", {"items": ["One", "Two", "Three"], "variable": "choice", "style": style}),
       el("h1", "hotspot", {"label": "Docs", "showOutline": True}, visible=False,
          events={"onClick": [{"type": "openUrl", "url": "https://example.com/docs?q=1"}]}),
     ]},
    {"id": "c2", "name": "Second", "background": {"assetId": "img1"},
     "elements": [el("b2", "button", {"label": "Back", "variant": "secondary", "style": style},
        events={"onClick": [{"type": "goToCard", "target": "back", "transition": "fade"}]})]},
  ]}
def w(d, name, obj):
    with open(os.path.join(d, name), 'w') as f:
        f.write(obj if isinstance(obj, str) else json.dumps(obj, indent=2, ensure_ascii=False))
w(V, 'minimal.threadgardenx', minimal)
w(V, 'full.threadgardenx', full)
# Valid: nested runIf at exactly max depth (8)
deep = copy.deepcopy(minimal)
a = [{"type": "showHide", "elementId": "x", "mode": "toggle"}]
for _ in range(7): a = [{"type": "runIf", "expr": "true", "then": a}]
deep['cards'][0]['onOpen'] = a
w(V, 'actions-max-depth.threadgardenx', deep)

def mut(name, fn):
    d = copy.deepcopy(full); fn(d); w(I, name + '.threadgardenx', d)
mut('unknown-top-field', lambda d: d.update(extra=1))
mut('unknown-card-field', lambda d: d['cards'][0].update(script="alert(1)"))
mut('unknown-element-field', lambda d: d['cards'][0]['elements'][0].update(onload="x"))
mut('unknown-prop', lambda d: d['cards'][0]['elements'][0]['props'].update(html="<img src=x onerror=alert(1)>"))
mut('unknown-element-type', lambda d: d['cards'][0]['elements'][0].update(type="script"))
mut('unknown-action', lambda d: d['cards'][0]['elements'][1]['events'].update(onClick=[{"type": "eval", "code": "1"}]))
mut('action-extra-field', lambda d: d['cards'][0]['elements'][1]['events']['onClick'][0].update(code="x"))
mut('wrong-version', lambda d: d.update(schemaVersion=3))
mut('empty-cards', lambda d: d.update(cards=[]))
mut('duplicate-card-id', lambda d: d['cards'][1].update(id="c1"))
mut('duplicate-element-id', lambda d: d['cards'][0]['elements'][1].update(id="t1"))
mut('bad-id', lambda d: d['cards'][0].update(id="../etc"))
mut('proto-variable', lambda d: d['variables'].update({"__proto__": 1}))
mut('constructor-variable', lambda d: d['variables'].update({"constructor": 1}))
mut('proto-asset-key', lambda d: d['assets'].update({"prototype": {"mime": "image/png", "bytesBase64": PNG}}))
mut('reserved-variable', lambda d: d['variables'].update({"true": 1}))
mut('javascript-url', lambda d: d['cards'][0]['elements'][5]['events']['onClick'][0].update(url="javascript:alert(1)"))
mut('file-url', lambda d: d['cards'][0]['elements'][5]['events']['onClick'][0].update(url="file:///etc/passwd"))
mut('data-url', lambda d: d['cards'][0]['elements'][5]['events']['onClick'][0].update(url="data:text/html,<script>alert(1)</script>"))
mut('css-injection-color', lambda d: d['cards'][0]['elements'][0]['props']['style'].update(textColor="red;background:url(https://evil)"))
mut('svg-asset', lambda d: d['assets'].update(img1={"mime": "image/png", "bytesBase64": base64.b64encode(b"<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>").decode()}))
mut('svg-mime', lambda d: d['assets'].update(img1={"mime": "image/svg+xml", "bytesBase64": PNG}))
mut('mime-mismatch', lambda d: d['assets'].update(img1={"mime": "image/jpeg", "bytesBase64": PNG}))
mut('corrupt-base64', lambda d: d['assets'].update(img1={"mime": "image/png", "bytesBase64": "!!!notbase64"}))
mut('huge-dimensions', lambda d: d['assets'].update(img1={"mime": "image/gif", "bytesBase64": base64.b64encode(b"GIF89a\xff\xff\xff\xff\x00\x00").decode()}))
mut('font-size-out-of-range', lambda d: d['cards'][0]['elements'][0]['props']['style'].update(fontSize=4000))
mut('negative-z', lambda d: d['cards'][0]['elements'][0].update(z=-1))
mut('coordinate-out-of-range', lambda d: d['cards'][0]['elements'][0].update(x=1e12))
mut('string-number', lambda d: d['cards'][0]['elements'][0].update(x="20"))
mut('expr-too-long', lambda d: d['cards'][0]['onOpen'][0].update(expr="1+" * 300 + "1"))
mut('long-name', lambda d: d.update(name="x" * 201))
mut('blank-name', lambda d: d.update(name="   "))
mut('null-value', lambda d: d['variables'].update(n=None))
mut('object-value', lambda d: d['variables'].update(n={"a": 1}))
mut('too-many-list-items', lambda d: d['cards'][0]['elements'][4]['props'].update(items=["x"] * 201))
d = copy.deepcopy(minimal)
a = [{"type": "showHide", "elementId": "x", "mode": "toggle"}]
for _ in range(8): a = [{"type": "runIf", "expr": "true", "then": a}]
d['cards'][0]['onOpen'] = a; w(I, 'actions-too-deep.threadgardenx', d)
d = copy.deepcopy(minimal); d['cards'] = [{"id": f"c{i}", "name": "c", "background": {}, "elements": []} for i in range(501)]
w(I, 'too-many-cards.threadgardenx', d)
d = copy.deepcopy(minimal); d['cards'][0]['elements'] = [el(f"e{i}", "hotspot", {"label": "", "showOutline": False}) for i in range(201)]
w(I, 'too-many-elements.threadgardenx', d)
w(I, 'not-json.threadgardenx', "this is not json")
w(I, 'truncated.threadgardenx', json.dumps(full)[:300])
w(I, 'json-array.threadgardenx', "[1,2,3]")
w(I, 'deep-nesting.threadgardenx', "[" * 5000 + "]" * 5000)
w(I, 'huge-number.threadgardenx', json.dumps(minimal).replace('"variables": {}', '"variables": {"n": 1e400}'))
w(I, 'empty.threadgardenx', "")

# ---- format version 2 (pages / goToPage) ---------------------------------
def v2(o):
    if isinstance(o, list): return [v2(x) for x in o]
    if isinstance(o, dict):
        return {('pages' if k == 'cards' else k): ('goToPage' if v == 'goToCard' else v2(v)) for k, v in o.items()}
    return o
full2 = v2(full); full2['schemaVersion'] = 2
w(V, 'full-v2.threadgardenx', full2)
both = copy.deepcopy(full2); both['cards'] = both['pages']
w(I, 'v2-both-page-keys.threadgardenx', both)

# ---- media (audio/video) -------------------------------------------------
media = copy.deepcopy(minimal)
media['media'] = {
  "med-vid": {"mime": "video/mp4", "kind": "video", "name": "Clip.mp4", "size": 123456},
  "med-snd": {"mime": "audio/mpeg", "kind": "audio", "name": "Ding.mp3", "size": 4567},
}
mp = lambda mid, **kw: dict({"mediaId": mid, "controls": True, "loop": False, "autoplay": False, "muted": False}, **kw)
media['cards'][0]['elements'] = [
  el("v1", "video", mp("med-vid", autoplay=True, muted=True), w=320, h=180),
  el("a1", "audio", mp("med-snd", controls=False)),
  el("a2", "audio", {"controls": True, "loop": True, "autoplay": False, "muted": False}),
  el("b1", "button", {"label": "Play", "variant": "primary", "style": style},
     events={"onClick": [{"type": "media", "elementId": "a1", "mode": "toggle"}, {"type": "media", "elementId": "v1", "mode": "stop"}]}),
]
w(V, 'media.threadgardenx', media)
def mmut(name, fn):
    d = copy.deepcopy(media); fn(d); w(I, name + '.threadgardenx', d)
mmut('media-bad-mime', lambda d: d['media']['med-vid'].update(mime="video/x-msvideo"))
mmut('media-kind-mismatch', lambda d: d['media']['med-snd'].update(kind="video"))
mmut('media-too-large', lambda d: d['media']['med-vid'].update(size=600 * 1024 * 1024))
mmut('media-bad-id', lambda d: d['media'].update({"../evil": d['media']['med-snd']}))
mmut('media-proto-key', lambda d: d['media'].update({"__proto__": d['media']['med-snd']}))
mmut('media-extra-field', lambda d: d['media']['med-vid'].update(path="/etc/passwd"))
mmut('media-prop-unknown', lambda d: d['cards'][0]['elements'][0]['props'].update(src="https://evil.example/x.mp4"))
mmut('media-action-bad-mode', lambda d: d['cards'][0]['elements'][3]['events']['onClick'][0].update(mode="explode"))
