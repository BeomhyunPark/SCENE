"""sRGB -> CMYK 표(33x33x33x4 바이트)를 만든다.

쓰는 법: python3 cmyk_table.py CGATS001Compat-v2-micro.icc cmyk.bin
프로파일은 pdfjs-dist에 든 CC0 파일이다. CMYK -> Lab 표만 들어 있어서 거꾸로 푼다. 잉크 합은 250%까지(뒷묻음을 막는 인쇄소 기준).
"""
import struct
import sys

import numpy as np

N, LIMIT = 33, 2.5
data = open(sys.argv[1], "rb").read()
at = next(o for s, o, _ in struct.iter_unpack(">4sII", data[132 : 132 + 12 * struct.unpack(">I", data[128:132])[0]]) if s == b"A2B0")
G = data[at + 10]
n_in, n_out = struct.unpack(">HH", data[at + 48 : at + 52])
table = np.frombuffer(data, ">u2", offset=at + 52, count=4 * n_in + G**4 * 3 + 3 * n_out).astype(float)
curves = table[: 4 * n_in].reshape(4, n_in) / 65535
clut = table[4 * n_in : 4 * n_in + G**4 * 3].reshape(-1, 3) / 65535
outs = table[-3 * n_out :].reshape(3, n_out)
grid_in = np.linspace(0, 1, n_in)


def lab_of(ink):
    x = np.stack([np.interp(ink[:, i], grid_in, curves[i]) for i in range(4)], 1) * (G - 1)
    low = np.minimum(x.astype(int), G - 2)
    part = x - low
    found = np.zeros((len(ink), 3))
    for corner in range(16):
        bits = np.array([(corner >> i) & 1 for i in range(4)])
        weight = np.where(bits, part, 1 - part).prod(1)
        i = ((low + bits) * np.array([G**3, G**2, G, 1])).sum(1)
        found += weight[:, None] * clut[i]
    coded = np.stack([np.interp(found[:, i], np.linspace(0, 1, n_out), outs[i]) for i in range(3)], 1)
    return np.stack([coded[:, 0] * 100 / 65280, coded[:, 1] / 256 - 128, coded[:, 2] / 256 - 128], 1)


WHITE = np.array([0.9642, 1.0, 0.8249])
f = lambda t: np.where(t > 216 / 24389, np.cbrt(np.maximum(t, 1e-9)), (24389 / 27 * t + 16) / 116)
inverse = lambda t: np.where(t**3 > 216 / 24389, t**3, (116 * t - 16) * 27 / 24389)


def xyz_to_lab(xyz):
    x, y, z = f(xyz / WHITE).T
    return np.stack([116 * y - 16, 500 * (x - y), 200 * (y - z)], 1)


def srgb_to_xyz(rgb):
    v = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    return v @ np.array([[0.4360747, 0.3850649, 0.1430804], [0.2225045, 0.7168786, 0.0606169], [0.0139322, 0.0971045, 0.7141733]]).T


axis = np.round(np.linspace(0, 255, N)) / 255
rgb = np.stack(np.meshgrid(axis, axis, axis, indexing="ij"), -1).reshape(-1, 3)
black = lab_of(np.array([[0.6, 0.5, 0.45, 0.95]]))[0, 0]
floor = inverse((black + 16) / 116)
want = xyz_to_lab(srgb_to_xyz(rgb) * (1 - floor) + WHITE * floor)
paper = lab_of(np.zeros((1, 4)))[0]
print("paper", paper.round(1), "black L", round(float(black), 1))

# 어두울수록 K를 더 쓴다. 색이 짙은 곳은 CMY로 충분하므로 K를 줄인다.
chroma = np.hypot(want[:, 1], want[:, 2])
key = np.clip((72 - want[:, 0]) / 60, 0, 1) ** 1.6 * np.clip(1 - chroma / 160, 0.3, 1) * 0.95
ink = np.column_stack([1 - rgb, np.zeros(len(rgb))])
ink[:, :3] = np.clip(ink[:, :3] - key[:, None] * 0.7, 0, 1)
ink[:, 3] = key


def fit(ink):
    over = ink.sum(1) > LIMIT
    cmy = ink[over, :3]
    ink[over, :3] = cmy * ((LIMIT - ink[over, 3]) / cmy.sum(1))[:, None]
    return ink


scale = np.array([1.0, 1.0, 1.0])
damp = np.full(len(ink), 20.0)


def cost(ink):
    miss = (lab_of(ink) - want) * scale
    lean = (ink[:, 3] - key) * 6
    return np.column_stack([miss, lean])


ink = fit(ink)
now = cost(ink)
for step in range(60):
    J = np.zeros((len(ink), 4, 4))
    for i in range(4):
        d = np.where(ink[:, i] > 0.5, -0.01, 0.01)
        moved = ink.copy()
        moved[:, i] += d
        J[:, :, i] = (cost(moved) - now) / d[:, None]
    A = np.einsum("nki,nkj->nij", J, J) + damp[:, None, None] * np.eye(4)
    g = np.einsum("nki,nk->ni", J, now)
    trial = fit(np.clip(ink - np.linalg.solve(A, g[:, :, None])[:, :, 0], 0, 1))
    new = cost(trial)
    good = (new**2).sum(1) < (now**2).sum(1)
    ink[good], now[good] = trial[good], new[good]
    damp = np.clip(np.where(good, damp * 0.5, damp * 3), 0.5, 1e6)
ink[-1] = 0
miss = np.sqrt((now[:, :3] ** 2).sum(1))
print("ink max", round(ink.sum(1).max() * 100), "dE median", np.median(miss).round(2), "90%", np.percentile(miss, 90).round(1), "max", miss.max().round(1))
np.round(ink * 255).astype(np.uint8).tofile(sys.argv[2])
if __name__ == "__main__":
    for c in [(255, 255, 255), (0, 0, 0), (128, 128, 128), (5, 42, 51), (244, 241, 230), (255, 138, 60), (15, 90, 80), (255, 0, 0), (0, 0, 255), (43, 45, 66)]:
        i = np.round(np.array(c) / 255 * (N - 1)).astype(int) @ [N * N, N, 1]
        print(c, (ink[i] * 100).round().astype(int), "dE", miss[i].round(1))
