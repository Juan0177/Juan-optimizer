"""Monta i fotogrammi di record.cjs: video 1440p, sottotitoli .srt e copione per la voce.

Uso: python3 compose.py <cartella di record.cjs> <cartella di uscita>
"""
import json
import os
import re
import subprocess
import sys
from functools import lru_cache
from multiprocessing import Pool

from PIL import Image, ImageDraw, ImageFont

SRC, OUT = sys.argv[1:3]
HERE = os.path.dirname(os.path.abspath(__file__))
LOGO = os.path.join(HERE, '../../apps/frontend/public/android-chrome-512x512.png')
FPS = 30
W, H = 2560, 1440  # la finestra è di 1778x1000: a 1080p i testi sarebbero piccoli
K = H / 1080  # le misure qui sotto sono pensate per 1080 righe
UI = (170, 13, 2220, 1249)  # riquadro del sito: i sottotitoli stanno sotto e non coprono nulla
BG, GOLD, TEXT, DIM = (6, 9, 18), (250, 212, 122), (240, 243, 250), (150, 160, 182)
CHARS_PER_SECOND = 15
FULL = (0.0, 0.0, 1778.0, 1000.0)  # finestra registrata
ZOOM, ZOOM_TIME = 1.6, 0.7
INTRO, OUTRO = 3.0, 7.0
FONTS = '/usr/share/fonts/opentype/inter/Inter-%s.otf'


@lru_cache(None)
def font(weight, size):
    return ImageFont.truetype(FONTS % weight, round(size * K))


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def framing(mark):
    """Inquadratura sul riquadro evidenziato: lo contiene sempre tutto, con un po' di margine."""
    if not mark:
        return FULL
    x, y, w, h = mark
    k = max(1.0, min(ZOOM, FULL[2] / (w + 160), FULL[3] / (h + 120)))
    zw, zh = FULL[2] / k, FULL[3] / k
    return (
        max(0.0, min(FULL[2] - zw, x + w / 2 - zw / 2)),
        max(0.0, min(FULL[3] - zh, y + h / 2 - zh / 2)),
        zw,
        zh,
    )


def zoom_at(s, t):
    q = ease((t - s['zt']) / ZOOM_TIME)
    return tuple(a + (b - a) * q for a, b in zip(s['zfrom'], s['z']))


def plan():
    """Le righe con i tempi: ogni riga dura almeno quanto serve a leggerla ad alta voce."""
    with open(os.path.join(SRC, 'timeline.json')) as f:
        lines = json.load(f)
    # il risultato si vede per primo
    lines.sort(key=lambda l: l['chapter'] != 'Il risultato')
    segs, t = [], INTRO
    for line in lines:
        need = len(line['text']) / CHARS_PER_SECOND + 0.7
        fixed = sum(s['dur'] for s in line['segs'])
        holds = [s for s in line['segs'] if s.get('stretch')]
        extra = max(0.0, need - fixed) / len(holds)
        line['start'] = t
        for s in line['segs']:
            s['t0'] = t
            s['dur'] += extra if s.get('stretch') else 0
            t += s['dur']
            s['line'] = line
            s['z'] = framing(s['mark'])
            last = segs[-1] if segs else None
            if last and last['z'] == s['z']:
                s['zfrom'], s['zt'] = last['zfrom'], last['zt']
            else:
                s['zfrom'], s['zt'] = zoom_at(last, s['t0']) if last else FULL, s['t0']
            segs.append(s)
        line['end'] = t
    return lines, segs, t


LINES, SEGS, END = plan()
TOTAL = END + OUTRO


@lru_cache(4)
def source(name):
    return Image.open(os.path.join(SRC, name)).convert('RGB')


@lru_cache(4)
def view(name, z):
    im = source(name)
    k = im.width / FULL[2]
    box = (z[0] * k, z[1] * k, (z[0] + z[2]) * k, (z[1] + z[3]) * k)
    return im.resize(UI[2:], Image.LANCZOS, box)


@lru_cache(2)
def band(index):
    """Fondo con capitolo e sottotitolo."""
    line = LINES[index]
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    f = font('Medium', 34)
    rows, row = [], ''
    for word in line['text'].split():
        if d.textlength(f'{row} {word}', font=f) > UI[2]:
            rows.append(row)
            row = word
        else:
            row = f'{row} {word}'.strip()
    rows.append(row)
    if len(rows) > 2:
        raise SystemExit(f'Sottotitolo troppo lungo: {line["text"]}')
    d.text((W / 2, 970 * K), line['chapter'], font=font('SemiBold', 22), fill=GOLD, anchor='mm')
    for i, r in enumerate(rows):
        d.text((W / 2, (1008 + i * 42) * K), r, font=f, fill=TEXT, anchor='mm')
    d.rectangle((UI[0] - 2, UI[1] - 2, UI[0] + UI[2] + 1, UI[1] + UI[3] + 1), outline=(44, 54, 78), width=2)
    return im


def card(rows, alpha):
    im = Image.new('RGB', (W, H), BG)
    logo = Image.open(LOGO).convert('RGBA').resize((240, 240), Image.LANCZOS)
    im.paste(logo, (W // 2 - 120, 333), logo)
    d = ImageDraw.Draw(im)
    y = 500
    for text, weight, size, color in rows:
        d.text((W / 2, y * K), text, font=font(weight, size), fill=color, anchor='mm')
        y += int(size * 1.35) + 18
    return Image.blend(Image.new('RGB', (W, H), BG), im, alpha)


def frame(t):
    if t < INTRO:
        return card(
            [('Juan-optimizer', 'Bold', 88, TEXT), ('La tua prima build, partendo da zero', 'Medium', 44, GOLD)],
            min(ease(t / 0.4), ease((INTRO - t) / 0.4)),
        )
    if t >= END:
        return card(
            [
                ('juan0177.github.io/Juan-optimizer', 'Bold', 60, GOLD),
                ('Basato su Stellar Optimizer (s-naveen) e Genshin Optimizer (frzyc)', 'Medium', 32, TEXT),
                ('Dati da Enka.network e Akasha. I manufatti vengono da più account, uniti per il video.', 'Regular', 26, DIM),
                ('Genshin Impact è di HoYoverse. Progetto non affiliato né approvato da HoYoverse.', 'Regular', 26, DIM),
            ],
            min(ease((t - END) / 0.4), ease((TOTAL - t) / 0.6)),
        )
    i = max(k for k, s in enumerate(SEGS) if s['t0'] <= t + 1e-6)
    s, prev = SEGS[i], SEGS[i - 1] if i else SEGS[i]
    dt = t - s['t0']
    im = band(LINES.index(s['line'])).copy()
    z = zoom_at(s, t)
    ui = view(s['img'], z)
    # dissolvenza quando la schermata cambia dopo un clic o una nuova riga, non mentre scorre o si scrive
    if dt < 0.2 and prev['img'] != s['img'] and (prev.get('click') or prev['line'] is not s['line']):
        ui = Image.blend(view(prev['img'], z), ui, ease(dt / 0.2))
    ui = ui.copy()
    kx = UI[2] / z[2]
    d = ImageDraw.Draw(ui, 'RGBA')
    if s['mark']:
        x, y, w, h = s['mark']
        q = 1 if prev['mark'] == s['mark'] else ease((dt - 0.25) / 0.3)
        pad = (6 + 14 * (1 - q)) * K
        rect = [(x - z[0]) * kx - pad, (y - z[1]) * kx - pad, (x + w - z[0]) * kx + pad, (y + h - z[1]) * kx + pad]
        shade = Image.new('L', ui.size, int(90 * q))
        ImageDraw.Draw(shade).rounded_rectangle(rect, 16, fill=0)
        ui.paste(BG, (0, 0), shade)
        d.rounded_rectangle(rect, 16, outline=(*GOLD, int(255 * q)), width=6)
    cx, cy = s['cursor']
    if s.get('to'):
        m = ease(dt / (s['dur'] - 0.1))
        cx, cy = cx + (s['to'][0] - cx) * m, cy + (s['to'][1] - cy) * m
    cx, cy = (cx - z[0]) * kx, (cy - z[1]) * kx
    if s.get('click'):
        r = (12 + 34 * dt / s['dur']) * K
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(*GOLD, int(255 * (1 - dt / s['dur']))), width=8)
    arrow = [(0, 0), (0, 34), (8, 27), (14, 40), (20, 37), (14, 25), (25, 25)]
    arrow = [(px * K, py * K) for px, py in arrow]
    d.polygon([(cx + px, cy + py) for px, py in arrow], fill=(255, 255, 255, 255))
    d.line([(cx + px, cy + py) for px, py in [*arrow, arrow[0]]], fill=(10, 12, 20, 255), width=3, joint='curve')
    im.paste(ui, UI[:2])
    return im


def render(job):
    index, first, last = job
    part = os.path.join(OUT, f'parte{index}.mp4')
    enc = subprocess.Popen(
        ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS),
         '-i', '-', '-c:v', 'libx264', '-threads', '1', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', part],
        stdin=subprocess.PIPE,
    )
    for n in range(first, last):
        enc.stdin.write(frame(n / FPS).tobytes())
    enc.stdin.close()
    if enc.wait():
        raise SystemExit(f'ffmpeg non riuscito: {part}')
    return part


def stamp(t, sep=','):
    ms = round(t * 1000)
    return f'{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02}{sep}{ms % 1000:03}'


def texts():
    with open(os.path.join(OUT, 'sottotitoli.srt'), 'w') as f:
        for i, l in enumerate(LINES, 1):
            f.write(f"{i}\n{stamp(l['start'])} --> {stamp(l['end'] - 0.05)}\n{l['text']}\n\n")
    with open(os.path.join(OUT, 'copione.md'), 'w') as f:
        f.write('# Copione per la voce\n\nOgni riga ha il minuto in cui inizia e quanti secondi hai per leggerla.\n')
        chapter = None
        for l in LINES:
            if l['chapter'] != chapter:
                chapter = l['chapter']
                f.write(f'\n## {chapter}\n\n')
            m, s = divmod(int(l['start']), 60)
            f.write(f"- **{m}:{s:02}** ({l['end'] - l['start']:.0f} s) {l['text']}\n")


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if len(sys.argv) > 3:  # prova: solo i fotogrammi ai secondi indicati
        for t in re.split(',', sys.argv[3]):
            frame(float(t)).save(os.path.join(OUT, f'prova-{t}.png'))
        raise SystemExit
    texts()
    frames = round(TOTAL * FPS)
    n = max(8, os.cpu_count() * 2)
    cuts = [frames * i // n for i in range(n + 1)]
    with Pool(os.cpu_count()) as pool:
        parts = pool.map(render, [(i, cuts[i], cuts[i + 1]) for i in range(n)], chunksize=1)
    names = os.path.join(OUT, 'parti.txt')
    with open(names, 'w') as f:
        f.writelines(f"file '{os.path.basename(p)}'\n" for p in parts)
    video = os.path.join(OUT, 'juan-optimizer-guida.mp4')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-i', names, '-c', 'copy',
                    '-movflags', '+faststart', video], check=True)
    for p in [*parts, names]:
        os.remove(p)
    print(f'{video}: {TOTAL:.0f} s')
