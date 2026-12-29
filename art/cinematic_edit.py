"""Edits the frames of cinematic_story.py and cinematic.py: titles, subtitles, final card, sound and the finished file.

python3 art/cinematic_edit.py <folder with frames> art/renders/cinematic.mp4

From the root of the project. Needs Pillow, ffmpeg, `npm install` and the fonts that come with macOS.
"""
import json
import multiprocessing
import os
import random
import subprocess
import sys
import tempfile

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

frames, target = sys.argv[1:]
FPS = 24
WORKERS = 3
# Every shot of the film: name of its frames and how many. `n` are those of cinematic_story.py; `s`, those of cinematic.py.
WORLDS = ['s7', *(f'n{k}' for k in range(8, 17))]
SHOTS = [('n0', 120), ('n1', 134), ('n2', 96), ('n3', 158), ('n4', 72), ('n5', 46), ('n6', 46), ('n7', 46), *((w, 30) for w in WORLDS), ('n17', 106),
         ('s0', 96), ('s1', 62), ('s2', 82), ('s3', 86), ('s4', 62), ('s5', 77), ('s6', 53)]
END = 82
W, H, FULL = 1920, 804, 1080
BOLD = '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf'
SMALL = '/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf'
ORANGE, BLUE, RED, WHITE = (255, 138, 76), (120, 175, 255), (255, 110, 100), (255, 255, 255)
VIOLET, GREEN = (200, 140, 255), (120, 255, 160)
NAMES = ['INVASIÓN DE LA SELVA', 'OPERACIÓN COSTA', 'CIUDAD EN LLAMAS', 'EL DESIERTO PERDIDO', 'CÓDIGO CONGELADO',
         'EL CORAZÓN DEL VOLCÁN', 'FÁBRICA DE PESADILLAS', 'ABISMO PROFUNDO', 'EL PLANETA ENEMIGO', 'LA ÚLTIMA BATALLA']
ROOM = 540  # width for the names of the worlds: the characters stand to the right of it
# shot, from, to (seconds of the shot), x, align, text, line below, its colour
CARDS = [
    ('n0', 0.8, 4.6, 130, 'l', 'AÑO 2089', 'ÓRBITA TERRESTRE', BLUE),
    ('n1', 1.7, 5.2, 130, 'l', 'NÉBULA', 'LA MENTE DE LA LEGIÓN OMEGA', VIOLET),
    ('n5', 0.1, 1.85, 130, 'l', 'ASALTO', 'FUSIL DE PLASMA', BLUE),
    ('n6', 0.1, 1.85, 130, 'l', 'SPREAD', 'DISPARO DE DISPERSIÓN', ORANGE),
    ('n7', 0.1, 1.85, 130, 'l', 'LÁSER', 'HAZ DE ENERGÍA', GREEN),
    *((w, 0.0, 1.25, 130, 'l', name, f'MUNDO {i + 1}', ORANGE) for i, (w, name) in enumerate(zip(WORLDS, NAMES))),
    ('s0', 0.5, 3.7, 130, 'l', 'LA SELVA', 'EL PRIMER NÚCLEO', ORANGE),
    ('s2', 1.45, 3.4, 130, 'l', 'COLOSO DE HIERRO', 'GUARDIÁN DEL PRIMER NÚCLEO', ORANGE),
    ('s3', 0.5, 3.4, 110, 'l', 'GILBERTITO', 'TÁCTICO  /  PRECISIÓN', RED),
    ('s3', 1.0, 3.4, W - 110, 'r', 'GAEL', 'ASALTO  /  ARMAS PESADAS', BLUE),
]


def spaced(draw, x, y, text, font, color, gap, align):
    width = sum(draw.textlength(c, font) + gap for c in text) - gap
    x -= {'l': 0, 'm': width / 2, 'r': width}[align]
    for c in text:
        draw.text((x, y), c, font=font, fill=color)
        x += draw.textlength(c, font) + gap


def wrapped(text, font, gap, room):
    """The text in as few lines as fit in `room` pixels."""
    rows = []
    for word in text.split():
        longer = f'{rows[-1]} {word}' if rows else word
        if rows and sum(font.getlength(c) + gap for c in longer) - gap <= room:
            rows[-1] = longer
        else:
            rows.append(word)
    return rows


def card(x, y, align, text, sub, color, size=104, small=30, room=W):
    """`y` is the top of the last line of the title; the lines before go above it."""
    layer = Image.new('RGBA', (W, H))
    d = ImageDraw.Draw(layer)
    font = ImageFont.truetype(BOLD, size)
    rows = wrapped(text, font, size * 0.05, room)
    for i, row in enumerate(rows):
        spaced(d, x, y - (len(rows) - 1 - i) * size * 0.95, row, font, WHITE, size * 0.05, align)
    spaced(d, x, y + size * 1.0, sub, ImageFont.truetype(SMALL, small), color, small * 0.2, align)
    # a wide soft darkness, so that it reads over sand, snow or the Earth, and a tight one around the letters
    left, top, right, bottom = layer.getbbox()
    dark = Image.new('L', (W, H))
    ImageDraw.Draw(dark).rectangle((left - 40, top - 20, right + 40, bottom + 25), fill=185)
    dark = dark.filter(ImageFilter.GaussianBlur(45))
    tight = layer.getchannel('A').filter(ImageFilter.GaussianBlur(7)).point(lambda v: min(255, int(v * 1.8)))
    shadow = Image.new('RGBA', (W, H))
    shadow.putalpha(ImageChops.screen(dark, tight))
    return Image.alpha_composite(shadow, layer)


def subtitle(who, text):
    """On the black band under the picture, like those of the stage videos."""
    layer = Image.new('RGBA', (W, FULL - (FULL + H) // 2))
    d = ImageDraw.Draw(layer)
    spaced(d, W / 2, 12, who, ImageFont.truetype(SMALL, 21), {'GAEL': BLUE, 'GILBERTITO': RED}.get(who, ORANGE), 5, 'm')
    spaced(d, W / 2, 44, text, ImageFont.truetype(SMALL, 42), WHITE, 0.5, 'm')
    return layer


def faded(layer, k):
    out = layer.copy()
    out.putalpha(layer.getchannel('A').point(lambda v: int(v * k)))
    return out


ready = [(c, card(c[3], 610, *c[4:], room=ROOM if c[0] in WORLDS else W)) for c in CARDS]
final = card(W / 2, 270, 'm', 'superGMO', 'LA ÚLTIMA RESISTENCIA', ORANGE, 190, 40)
lines = json.loads(subprocess.run(['npx', 'tsx', 'tools/stage-videos/cinematic.ts', '--lines'], check=True, capture_output=True, text=True).stdout)
lines = [(l['from'], l['to'], subtitle(l['who'], l['text'])) for l in lines]
grain = []
random.seed(1)
for _ in range(6):
    grain.append(Image.frombytes('L', (W // 2, H // 2), random.randbytes(W * H // 4)).resize((W, H)).point(lambda v: 118 + v * 20 // 255))

COUNT = dict(SHOTS)
FIRST, LAST = SHOTS[0][0], SHOTS[-1][0]
PLAN = [(s, f) for s, count in SHOTS for f in range(count)] + [(None, f) for f in range(END)]


def shot_frame(s, f):
    picture = Image.open(os.path.join(frames, f'{s}_{f:03d}.png')).convert('RGB')
    if picture.size != (W, H):
        picture = picture.resize((W, H))
    t = f / FPS
    for (shot, a, b, *_), layer in ready:
        if shot == s and a <= t <= b:
            ease = min(0.3, (b - a) / 8)
            words = faded(layer, max(0, min(1, (t - a) / ease, (b - t) / ease)))
            picture.paste(words, (0, 0), words)
    if s == FIRST and f < 20:  # from black
        picture = Image.blend(Image.new('RGB', (W, H)), picture, f / 20)
    if s == LAST and f >= COUNT[s] - 3:  # the blow
        picture = Image.blend(picture, Image.new('RGB', (W, H), (255, 214, 180)), (f - COUNT[s] + 4) / 4)
    return picture


def end_frame(f):
    flash = max(0, 1 - f / 9)
    picture = Image.new('RGB', (W, H), tuple(int(c * flash ** 2) for c in (255, 190, 140)))
    words = faded(final, min(1, f / 10, (END - 1 - f) / 16))
    picture.paste(words, (0, 0), words)
    return picture


def compose(n):
    """The whole picture of frame n of the film, as raw bytes."""
    s, f = PLAN[n]
    picture = end_frame(f) if s is None else shot_frame(s, f)
    picture = ImageChops.overlay(picture, Image.merge('RGB', [grain[n % 6]] * 3))
    page = Image.new('RGB', (W, FULL))
    page.paste(picture, (0, (FULL - H) // 2))
    t = n / FPS
    for a, b, layer in lines:
        if a <= t <= b:
            words = faded(layer, min(1, (t - a) / 0.12, (b - t) / 0.12))
            page.paste(words, (0, (FULL + H) // 2), words)
    return page.tobytes()


os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
with tempfile.TemporaryDirectory() as tmp, multiprocessing.get_context('fork').Pool(WORKERS) as pool:
    pcm = os.path.join(tmp, 'sound.pcm')
    subprocess.run(['npx', 'tsx', 'tools/stage-videos/cinematic.ts', pcm], check=True)
    out = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{FULL}', '-r', str(FPS), '-i', '-',
                            '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', pcm, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
                            '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', target], stdin=subprocess.PIPE)
    for start in range(0, len(PLAN), 24):  # a second at a time, so memory stays small
        for page in pool.map(compose, range(start, min(start + 24, len(PLAN))), 4):
            out.stdin.write(page)
    out.stdin.close()
    if out.wait():
        sys.exit('ffmpeg failed')
print(target, len(PLAN) / FPS, 'seconds')
