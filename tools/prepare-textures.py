"""Turns the source images in assets/textures-source into the files the game loads from assets/textures.

    python -m pip install pillow numpy
    python tools/prepare-textures.py

Tiles: the tone step at the edges is evened out so they repeat cleanly, and *-relief.jpg is derived from the
picture (r, g = slope along u and v, b = height). Panoramas are only recompressed.
"""
from pathlib import Path

import numpy as np
from PIL import Image

ASSETS = Path(__file__).resolve().parent.parent / 'assets'
SOURCE = ASSETS / 'textures-source'
OUT = ASSETS / 'textures'

# output name: (source file name, size, how much of the large blotches to flatten, relief blur radius or None)
TILES = {
    'fibres': ('05-fibres', 2048, 0.3, 30),
    'membrane': ('06-membrane', 2048, 0.65, 22),
    'web': ('07-web', 2048, 0, None),
    'flow': ('08-flow', 1024, 0, None),
}
# The canyon picture (04-canyon-unused) is left out on purpose: its ground and horizon look wrong as a sky.
SKY = {
    'sky-light': '03-sky-light',
    'sky-macrophages': '01-sky-macrophages',
    'sky-dark': '02-sky-dark',
}


def source(name):
    return Image.open(SOURCE / f'{name}.jpeg').convert('RGB')


def blur(a, sigma):
    """Gaussian blur that wraps round the edges."""
    fy = np.fft.fftfreq(a.shape[0])[:, None]
    fx = np.fft.rfftfreq(a.shape[1])[None]
    k = np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))
    return np.fft.irfft2(np.fft.rfft2(a, axes=(0, 1)) * (k[..., None] if a.ndim == 3 else k), s=a.shape[:2], axes=(0, 1))


def heal(a, reach=220):
    """Spreads the tone difference between the first and last row over `reach` pixels on both sides of the seam."""
    step = a[-3:].mean(0) - a[:3].mean(0)
    pad = np.pad(step, ((60, 60), (0, 0)), 'wrap')
    kernel = np.hanning(81) / np.hanning(81).sum()
    step = np.stack([np.convolve(pad[:, c], kernel, 'same')[60:-60] for c in range(3)], 1)
    t = np.clip(1 - np.arange(a.shape[0]) / reach, 0, 1)
    ramp = (t * t * (3 - 2 * t))[:, None, None] / 2
    return a + step[None] * ramp - step[None] * ramp[::-1]


def save(a, name, **kw):
    path = OUT / f'{name}.jpg'
    (a if isinstance(a, Image.Image) else Image.fromarray(np.clip(a + 0.5, 0, 255).astype('uint8'))).save(path, optimize=True, **kw)
    print(f'{path.name}: {path.stat().st_size // 1024} KB')


for name, (key, size, flatten, radius) in TILES.items():
    a = np.asarray(source(key)).astype(np.float32)
    a = heal(heal(a).transpose(1, 0, 2)).transpose(1, 0, 2)
    if flatten:
        a -= flatten * (blur(a, 170) - a.mean((0, 1)))
    im = Image.fromarray(np.clip(a, 0, 255).astype('uint8'))
    save(im if size == im.width else im.resize((size, size), Image.LANCZOS), name, quality=88)
    if radius:
        g = np.asarray(im.resize((1024, 1024), Image.LANCZOS)).astype(np.float32) @ [0.3, 0.59, 0.11]
        h = blur(g, 0.8) - blur(g, radius)
        h /= h.std() * 5
        slope = [(np.roll(h, -1, 1) - np.roll(h, 1, 1)), (np.roll(h, 1, 0) - np.roll(h, -1, 0))]  # v points up
        k = 1 / (4 * np.std(slope))
        save(np.stack([slope[0] * k, slope[1] * k, h], 2) * 127 + 128, f'{name}-relief', quality=92, subsampling=0)

for name, key in SKY.items():
    save(source(key), name, quality=86)
