# Higgsfield macro photos -> maps for the bombs and the box. Also measures real outlines (rose petal, oat flake) into src/outlines.js
import numpy as np, json
from PIL import Image, ImageFilter
def load(n, s): return np.asarray(Image.open(f'gen/tex-src/{n}.png').convert('RGB').resize((s, s), Image.LANCZOS), np.float32) / 255
def blur(a, r):  # wrap-around gaussian
    f = np.fft.fftfreq(a.shape[0]); g = np.exp(-2 * (np.pi * r) ** 2 * (f[:, None] ** 2 + f[None] ** 2)); return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
def seamless(a):  # one axis at a time: cross-fade with a half-offset copy near the borders
    n = a.shape[0]; t = np.abs(np.linspace(-1, 1, n)); e = np.clip((1 - t) / .22, 0, 1); e = e * e * (3 - 2 * e)
    for ax in (0, 1): w = e.reshape([n if k == ax else 1 for k in range(a.ndim)]); a = a * w + np.roll(a, n // 2, ax) * (1 - w)
    return a
def save(a, n, q=90): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('uint8')).save(f'public/{n}.webp', quality=q, method=6)
# powder: RG = height gradient, B = flattened brightness
L = load('powder4', 2048).mean(2); L = L - blur(L, 60); L = seamless(L); L /= L.std(); L = np.clip(L, -3.6, 3.2); h = blur(L, .8)
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5; gy = -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5
save(np.stack([.5 + gx * .22, .5 + gy * .22, .5 + L * .13], 2), 'powder', 88); print('powder', gx.std())
# cut-outs on black: crop to the object, push its colours outwards so that no black fringe is ever sampled
def med(m): return np.asarray(Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.MedianFilter(9))) > 127
def cut(n, s, square):
    a = np.asarray(Image.open(f'gen/tex-src/{n}.png').convert('RGB'), np.float32) / 255; m = med(a.max(2) > .13); ys, xs = np.where(m); x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    if square: cx, cy, r = (x0 + x1) / 2, (y0 + y1) / 2, max(x1 - x0, y1 - y0) / 2; x0, x1, y0, y1 = [int(v) for v in (cx - r, cx + r, cy - r, cy + r)]
    a, m = a[y0:y1 + 1, x0:x1 + 1], m[y0:y1 + 1, x0:x1 + 1]; sh = m.shape
    a = np.asarray(Image.fromarray((a * 255).astype('uint8')).resize((s, s), Image.LANCZOS), np.float32) / 255; w = np.asarray(Image.fromarray((m * 255).astype('uint8')).resize((s, s), Image.LANCZOS).filter(ImageFilter.MinFilter(9)), np.float32) / 255
    acc, wa = a * w[..., None], w.copy(); src = acc.copy()
    for r in (2, 4, 8, 16, 32, 64, 128):
        f = lambda c: np.asarray(Image.fromarray((np.clip(c, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
        bw = f(w); bc = np.stack([f(src[..., i]) for i in range(3)], 2); g = (np.clip(1 - wa, 0, 1) * np.clip(bw * 8, 0, 1))[..., None]; acc = acc + bc / np.maximum(bw, .01)[..., None] * g; wa = wa + g[..., 0]
    save(acc, n.rstrip('2'), 90); return m, sh
cut('orange', 1024, True); cut('fig', 1024, True)
def edges(m, sh):  # left and right edge for 41 heights, base first
    P = []
    for k in range(41):
        y = min(max(round((1 - k / 40) * (sh[0] - 1)), 2), sh[0] - 3); xs = np.where(m[y])[0]; P.append([round(float(xs.min() / sh[1] * 2 - 1), 3), round(float(xs.max() / sh[1] * 2 - 1), 3)] if len(xs) else P[-1])
    return P
P = edges(*cut('petal2', 1024, False)); G = edges(*cut('sepal', 512, False))
m, sh = cut('oat', 512, False); O = []  # flake: radius for 72 directions, box is -1..1 on both axes
yy, xx = np.mgrid[0:sh[0], 0:sh[1]]; X = xx / sh[1] * 2 - 1; Y = 1 - yy / sh[0] * 2; A = np.arctan2(Y, X); RR = np.hypot(X, Y)
for k in range(72):
    d = np.abs(np.angle(np.exp(1j * (A - k / 72 * 2 * np.pi)))) < .03; O.append(round(float(RR[d & m].max()), 3))
open('src/outlines.js', 'w').write('// measured from the photos by gen/textures.py\nexport const PETAL = ' + json.dumps(P, separators=(',', ':')) + ';\nexport const SEPAL = ' + json.dumps(G, separators=(',', ':')) + ';\nexport const OAT = ' + json.dumps(O, separators=(',', ':')) + ';\n'); print(sh)
for n in ('gold', 'nib'):
    a = load(n, 1024); l = a.mean(2); a = a / (blur(l, 90) / l.mean())[..., None]; save(seamless(a), n, 86)
# box papers
L = load('linen', 1024).mean(2); L = seamless(L / blur(L, 60)); L = (L - L.mean()) / L.std(); save(.7 + L * .15, 'linen')
Image.open('gen/tex-src/marble.png').convert('RGB').resize((2048, 2048), Image.LANCZOS).save('public/marble.webp', quality=86, method=6)
