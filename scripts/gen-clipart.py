"""Original 90s-style clipart for ThreadGardenX (drawn from scratch; no third-party art).

Writes clipart/svg/<name>.svg (128x128 viewBox). Style rules: 4px black
outlines, flat VGA-era colours, one white shine where it helps, no gradients.
Run: python3 scripts/gen-clipart.py
"""
import os

K = '#000000'
C = dict(red='#E8121B', yellow='#FFE81A', gold='#F5B800', orange='#FF8C00', green='#16A820', lime='#7CE040',
         blue='#1438D8', navy='#0A1F8A', cyan='#3DE0F0', teal='#0A9CA8', magenta='#C21FC2', pink='#FF7FD0',
         beige='#E9DDB8', tan='#C9B68A', grey='#B4B4B4', dgrey='#5A5A5A', white='#FFFFFF', brown='#9A5A1E',
         skin='#FFCC99', purple='#7A2CC8')

def svg(body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">'
            f'<title>{title}</title><g stroke="{K}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">'
            f'{body}</g></svg>')

def shine(x, y, rx=7, ry=4, rot=-35):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="#fff" stroke="none" transform="rotate({rot} {x} {y})"/>'

ART = {}

ART['computer'] = ('Computer', f'''
<rect x="20" y="10" width="88" height="70" rx="6" fill="{C['beige']}"/>
<rect x="30" y="19" width="68" height="48" rx="3" fill="{C['navy']}"/>
<path d="M38 32h22M38 42h34M38 52h16" stroke="{C['lime']}" stroke-width="4"/>
<rect x="76" y="48" width="12" height="8" fill="{C['lime']}" stroke="none"/>
<rect x="88" y="70" width="12" height="4" fill="{C['dgrey']}" stroke="none"/>
<path d="M50 80h28l4 10H46z" fill="{C['tan']}"/>
<rect x="12" y="94" width="104" height="22" rx="4" fill="{C['beige']}"/>
<path d="M22 102h84M22 109h84" stroke="{C['tan']}" stroke-width="3" stroke-dasharray="5 3"/>
{shine(38, 26, 6, 3)}''')

ART['floppy-disk'] = ('Floppy disk', f'''
<path d="M18 14h84l10 10v90H18z" fill="{C['blue']}"/>
<rect x="38" y="14" width="50" height="34" fill="{C['grey']}"/>
<rect x="70" y="20" width="10" height="22" fill="{C['dgrey']}"/>
<rect x="30" y="62" width="70" height="46" rx="2" fill="{C['white']}"/>
<path d="M38 74h54M38 85h54M38 96h40" stroke="{C['red']}" stroke-width="3"/>
<rect x="22" y="100" width="6" height="8" fill="{C['dgrey']}" stroke="none"/>''')

ART['light-bulb'] = ('Light bulb', f'''
<path d="M64 14c-20 0-34 15-34 33 0 13 7 20 13 27 4 5 5 9 5 13h32c0-4 1-8 5-13 6-7 13-14 13-27 0-18-14-33-34-33z" fill="{C['yellow']}"/>
<rect x="46" y="87" width="36" height="22" rx="3" fill="{C['grey']}"/>
<path d="M46 95h36M46 102h36" stroke-width="3"/>
<path d="M56 109h16l-4 8h-8z" fill="{C['dgrey']}"/>
<path d="M56 64l8-14 8 14" fill="none" stroke="{C['orange']}" stroke-width="4"/>
<path d="M14 28l-8-6M114 28l8-6M10 50H2M118 50h8" stroke-width="4"/>
{shine(48, 32, 8, 5)}''')

def starburst(cx, cy, r1, r2, n):
    import math
    pts = []
    for i in range(n * 2):
        r = r1 if i % 2 == 0 else r2
        a = math.pi * i / n - math.pi / 2
        pts.append(f'{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}')
    return ' '.join(pts)

ART['new-burst'] = ('New! burst', f'''
<polygon points="{starburst(64, 64, 60, 44, 14)}" fill="{C['red']}"/>
<polygon points="{starburst(64, 64, 44, 36, 14)}" fill="{C['yellow']}" stroke-width="3"/>
<text x="64" y="72" text-anchor="middle" font-family="Arial Black, Impact, Helvetica, sans-serif" font-weight="900" font-size="22" fill="{C['red']}" stroke-width="1.5" transform="rotate(-12 64 64)">NEW!</text>''')

ART['smiley'] = ('Smiley face', f'''
<circle cx="64" cy="64" r="52" fill="{C['yellow']}"/>
<ellipse cx="46" cy="50" rx="7" ry="11" fill="{K}"/>
<ellipse cx="82" cy="50" rx="7" ry="11" fill="{K}"/>
<path d="M34 74c8 20 52 20 60 0" fill="none" stroke-width="6"/>
{shine(36, 30, 10, 5)}''')

ART['thumbs-up'] = ('Thumbs up', f'''
<path d="M40 56h10l14-30c3-7 15-6 15 4 0 9-3 16-6 24h28c8 0 12 7 9 13 5 3 5 10 0 13 4 4 2 11-3 13 3 5-1 12-8 12H54c-6 0-10-3-14-6z" fill="{C['skin']}"/>
<path d="M86 69h14M86 82h14M86 95h11" stroke-width="3"/>
<rect x="14" y="52" width="28" height="62" rx="3" fill="{C['blue']}"/>
<circle cx="28" cy="102" r="4" fill="{C['white']}" stroke-width="2.5"/>''')

ART['telephone'] = ('Telephone', f'''
<path d="M28 60h72l12 50H16z" fill="{C['red']}"/>
<circle cx="64" cy="84" r="18" fill="{C['white']}"/>
<circle cx="64" cy="84" r="6" fill="{C['grey']}" stroke-width="3"/>
<path d="M64 70v0M75 75v0M78 87v0M71 97v0M57 97v0M50 87v0M53 75v0" stroke-width="5"/>
<path d="M14 40c0-14 20-20 50-20s50 6 50 20v8c0 4-3 6-7 6H92c-4 0-6-3-6-6v-6c-6-2-14-3-22-3s-16 1-22 3v6c0 3-2 6-6 6H21c-4 0-7-2-7-6z" fill="{C['red']}"/>
{shine(30, 30, 8, 3, -10)}''')

ART['envelope'] = ('Envelope', f'''
<path d="M6 46h14M2 62h18M8 78h12" stroke-width="4"/>
<rect x="26" y="30" width="96" height="66" rx="3" fill="{C['white']}"/>
<path d="M26 34l48 34 48-34" fill="none"/>
<path d="M26 96l34-28M122 96L88 68" fill="none" stroke-width="3"/>
<rect x="98" y="38" width="16" height="18" fill="{C['red']}" stroke-width="3"/>''')

ART['house'] = ('House', f'''
<rect x="84" y="20" width="14" height="28" fill="{C['brown']}"/>
<path d="M10 62L64 16l54 46z" fill="{C['red']}"/>
<rect x="22" y="60" width="84" height="54" fill="{C['yellow']}"/>
<rect x="54" y="78" width="22" height="36" fill="{C['brown']}"/>
<circle cx="71" cy="97" r="2" fill="{K}" stroke="none"/>
<rect x="30" y="72" width="18" height="18" fill="{C['cyan']}"/>
<path d="M39 72v18M30 81h18" stroke-width="3"/>
<rect x="84" y="72" width="16" height="18" fill="{C['cyan']}"/>
<path d="M92 72v18M84 81h16" stroke-width="3"/>
<path d="M4 116h120" stroke="{C['green']}" stroke-width="6"/>''')

ART['globe'] = ('Globe', f'''
<circle cx="64" cy="60" r="46" fill="{C['blue']}"/>
<path d="M36 30c10 2 14 10 10 18-4 7 4 12 0 20-3 6-12 4-16-4-5-10-4-26 6-34z" fill="{C['green']}" stroke-width="3"/>
<path d="M70 22c14 2 24 10 30 22-6 4-14 0-18 6-4 7 4 14-2 22-6 9-16 4-16-6 0-8-8-10-6-20 2-8 6-12 12-24z" fill="{C['green']}" stroke-width="3"/>
<ellipse cx="64" cy="60" rx="20" ry="46" fill="none" stroke-width="2"/>
<path d="M18 60h92" stroke-width="2"/>
<path d="M40 112h48M64 106v6" stroke-width="5"/>
{shine(42, 32, 9, 5)}''')

ART['alarm-clock'] = ('Alarm clock', f'''
<path d="M28 108l-8 12M100 108l8 12" stroke-width="6"/>
<circle cx="30" cy="26" r="14" fill="{C['grey']}"/>
<circle cx="98" cy="26" r="14" fill="{C['grey']}"/>
<circle cx="64" cy="70" r="46" fill="{C['red']}"/>
<circle cx="64" cy="70" r="36" fill="{C['white']}"/>
<path d="M64 42v4M64 94v4M36 70h4M88 70h4" stroke-width="3"/>
<path d="M64 70V50M64 70l14 10" stroke-width="5"/>
<circle cx="64" cy="70" r="3" fill="{K}"/>
{shine(40, 40, 8, 4)}''')

ART['arrow'] = ('Arrow', f'''
<path d="M16 58h62V32l46 38-46 38V82H16z" fill="#0B6E12"/>
<path d="M8 50h62V24l46 38-46 38V74H8z" fill="{C['green']}"/>
{shine(28, 56, 10, 3, 0)}''')

ART['trophy'] = ('Trophy', f'''
<path d="M30 26c-18 0-20 30 6 32M98 26c18 0 20 30-6 32" fill="none" stroke-width="6"/>
<path d="M30 14h68v20c0 22-14 36-34 36S30 56 30 34z" fill="{C['gold']}"/>
<rect x="56" y="70" width="16" height="16" fill="{C['gold']}"/>
<rect x="40" y="86" width="48" height="12" fill="{C['gold']}"/>
<rect x="30" y="98" width="68" height="18" fill="{C['brown']}"/>
<text x="64" y="50" text-anchor="middle" font-family="Arial Black, Impact, sans-serif" font-weight="900" font-size="26" fill="{C['white']}" stroke-width="2">1</text>
{shine(42, 26, 6, 3, -60)}''')

ART['pencil'] = ('Pencil', f'''
<g transform="rotate(-45 64 64)">
<rect x="14" y="50" width="16" height="28" rx="4" fill="{C['pink']}"/>
<rect x="28" y="50" width="12" height="28" fill="{C['grey']}"/>
<rect x="40" y="50" width="58" height="28" fill="{C['yellow']}"/>
<path d="M40 59h58M40 69h58" stroke-width="2"/>
<path d="M98 50l24 14-24 14z" fill="{C['skin']}"/>
<path d="M114 59l8 5-8 5z" fill="{K}"/>
</g>''')

ART['magnifying-glass'] = ('Magnifying glass', f'''
<path d="M78 78l34 34" stroke-width="16"/>
<path d="M78 78l34 34" stroke="{C['brown']}" stroke-width="9"/>
<circle cx="52" cy="52" r="38" fill="{C['grey']}"/>
<circle cx="52" cy="52" r="28" fill="{C['cyan']}"/>
{shine(40, 40, 10, 5)}''')

ART['coffee-cup'] = ('Coffee cup', f'''
<path d="M42 10c-8 8 8 12 0 22M60 8c-8 8 8 12 0 22M78 10c-8 8 8 12 0 22" fill="none" stroke-width="3"/>
<path d="M92 56c22-6 22 32 0 30" fill="none" stroke-width="10"/>
<path d="M92 56c22-6 22 32 0 30" fill="none" stroke="{C['white']}" stroke-width="3"/>
<path d="M24 40h72v50c0 14-10 22-24 22H48c-14 0-24-8-24-22z" fill="{C['white']}"/>
<path d="M24 52h72" stroke-width="3"/>
<ellipse cx="60" cy="46" rx="34" ry="4" fill="{C['brown']}" stroke="none"/>
<path d="M50 74c-6-8 8-14 10-4 2-10 16-4 10 4l-10 12z" fill="{C['red']}" stroke-width="3"/>''')

ART['cool-sun'] = ('Sun with sunglasses', f'''
<polygon points="{starburst(64, 64, 60, 40, 12)}" fill="{C['orange']}"/>
<circle cx="64" cy="64" r="38" fill="{C['yellow']}"/>
<path d="M30 56h68" stroke-width="5"/>
<path d="M32 56h26c0 12-6 16-13 16s-13-6-13-16zM70 56h26c0 12-6 16-13 16s-13-6-13-16z" fill="{K}"/>
<path d="M48 84c8 8 24 8 32 0" fill="none" stroke-width="5"/>
{shine(40, 60, 4, 2, 0)}{shine(78, 60, 4, 2, 0)}''')

ART['music-notes'] = ('Music notes', f'''
<path d="M44 92V28l58-14v64" fill="none" stroke-width="7"/>
<path d="M44 28l58-14v14l-58 14z" fill="{K}"/>
<ellipse cx="32" cy="94" rx="15" ry="11" fill="{C['magenta']}" transform="rotate(-20 32 94)"/>
<ellipse cx="90" cy="80" rx="15" ry="11" fill="{C['magenta']}" transform="rotate(-20 90 80)"/>
{shine(28, 90, 5, 3)}{shine(86, 76, 5, 3)}''')

ART['book'] = ('Book', f'''
<path d="M24 18h70c6 0 10 4 10 10v84H34c-6 0-10-4-10-10z" fill="{C['white']}"/>
<path d="M24 18h66v80H34c-6 0-10 4-10 4z" fill="{C['red']}"/>
<path d="M34 112c-6 0-10-4-10-10s4-4 10-4h70" fill="none"/>
<rect x="40" y="34" width="38" height="16" fill="{C['yellow']}" stroke-width="3"/>
<path d="M24 102V28" stroke-width="4"/>''')

ART['checkmark'] = ('Check mark', f'''
<path d="M10 66l24-24 18 18 42-44 24 24-66 68z" fill="{C['green']}"/>
{shine(28, 54, 7, 3, -45)}''')

ART['cross'] = ('Cross', f'''
<path d="M30 10l34 34 34-34 20 20-34 34 34 34-20 20-34-34-34 34-20-20 34-34-34-34z" fill="{C['red']}"/>
{shine(30, 26, 7, 3, 45)}''')

ART['under-construction'] = ('Under construction', f'''
<path d="M24 76v42M104 76v42" stroke-width="6"/>
<rect x="6" y="42" width="116" height="36" rx="3" fill="{C['yellow']}"/>
<clipPath id="uc"><rect x="6" y="42" width="116" height="36" rx="3"/></clipPath>
<g clip-path="url(#uc)" stroke="none" fill="{K}"><path d="M0 42h12l-24 36h-12zM28 42h12L16 78H4zM56 42h12L44 78H32zM84 42h12L72 78H60zM112 42h12l-24 36H88zM140 42h12l-24 36h-12z"/></g>
<rect x="6" y="42" width="116" height="36" rx="3" fill="none"/>
<path d="M64 8L96 40H32z" fill="{C['orange']}"/>
<text x="64" y="35" text-anchor="middle" font-family="Arial Black, Impact, sans-serif" font-weight="900" font-size="20" fill="{K}" stroke="none">!</text>''')

ART['star'] = ('Star', f'''
<polygon points="{starburst(64, 66, 58, 24, 5)}" fill="{C['yellow']}"/>
{shine(50, 48, 7, 3)}''')

ART['heart'] = ('Heart', f'''
<path d="M64 112C20 82 8 58 8 40 8 22 22 10 38 10c12 0 20 6 26 16 6-10 14-16 26-16 16 0 30 12 30 30 0 18-12 42-56 72z" fill="{C['red']}"/>
{shine(32, 32, 10, 5)}''')

ART['birthday-cake'] = ('Birthday cake', f'''
<path d="M40 24v16M64 20v20M88 24v16" stroke="{C['cyan']}" stroke-width="6"/>
<path d="M40 8c5 6 6 10 0 14-6-4-5-8 0-14zM64 4c5 6 6 10 0 14-6-4-5-8 0-14zM88 8c5 6 6 10 0 14-6-4-5-8 0-14z" fill="{C['orange']}" stroke-width="2.5"/>
<rect x="18" y="40" width="92" height="30" rx="4" fill="{C['pink']}"/>
<path d="M18 52c8 8 15-6 23 2s15-6 23 2 15-6 23 2 15-6 23 2" fill="none" stroke="{C['white']}" stroke-width="5"/>
<rect x="10" y="70" width="108" height="40" rx="4" fill="{C['brown']}"/>
<path d="M10 86h108" stroke="{C['yellow']}" stroke-width="5"/>
<rect x="4" y="110" width="120" height="8" rx="3" fill="{C['grey']}"/>''')

out = os.path.join(os.path.dirname(__file__), '..', 'clipart', 'svg')
os.makedirs(out, exist_ok=True)
for name, (title, body) in ART.items():
    open(os.path.join(out, f'{name}.svg'), 'w').write(svg(body, title))
print(len(ART), 'clipart files')
