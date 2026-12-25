"""Draws the knitted artwork for the Christmas email and /navidad.

Every picture is a grid of stitches (one character per stitch), rendered as
V-shaped knit. The recipient's name in the email is an HTML table on the same
61-stitch grid, so it lines up with these bands.

    python3 scripts/navidad-art.py          # writes public/navidad/
"""
import os
import cv2
import numpy as np

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "navidad")
COLS = 61
SW, SH = 20, 18  # one stitch, at 2x (10 x 9 css px)

PAL = {  # RGB
    ".": (30, 75, 89),     # base teal
    "o": (247, 239, 225),  # cream
    "r": (196, 58, 58),    # cranberry
    "b": (125, 180, 197),  # Cardigan teal, light
    "y": (236, 180, 74),   # mustard
    "R": (92, 52, 60), "Y": (112, 104, 84), "B": (62, 112, 127), "O": (112, 137, 141),  # bulbs, off
    "#": (244, 247, 247),  # page
    "d": (24, 62, 74),     # rib shadow
}

FONT = {
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "I": ["111", "010", "010", "010", "010", "010", "111"],
    "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "N": ["10001", "11001", "10101", "10101", "10011", "10001", "10001"],
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
}

DEER = [
    "..o.o........",
    "o.o.o.o......",
    "ooo.ooo......",
    ".ooooo.......",
    "...oo........",
    ".ooooo.......",
    "oooooo.......",
    "r..ooo.....oo",
    "...oooooooooo",
    "...ooooooooo.",
    "...ooooooooo.",
    "...ooooooooo.",
    "...oo.oo.ooo.",
    "...o..o..o.o.",
    "...o..o..o.o.",
    "...o..o..o.o.",
]
TREE = [
    "....y....",
    "....b....",
    "...bbb...",
    "..bbbbb..",
    "...bbb...",
    "..bbrbb..",
    ".bbbbbbb.",
    "...bbb...",
    "..bybbb..",
    ".bbbbrbb.",
    "bbbbbbbbb",
    "....r....",
    "....r....",
]
FLAKE = [
    "....o....",
    ".o..o..o.",
    "..o.o.o..",
    "...ooo...",
    "ooooooooo",
    "...ooo...",
    "..o.o.o..",
    ".o..o..o.",
    "....o....",
]


def blank(rows, cols=COLS, fill="."):
    return [[fill] * cols for _ in range(rows)]


def put(g, sprite, r, c):
    for i, line in enumerate(sprite):
        for j, ch in enumerate(line):
            if ch != "." and 0 <= r + i < len(g) and 0 <= c + j < len(g[0]):
                g[r + i][c + j] = ch


def mirror(sprite):
    return [line[::-1] for line in sprite]


def word(text, color="o"):
    rows = [""] * 7
    for k, ch in enumerate(text):
        for i in range(7):
            rows[i] += ("." if k else "") + FONT[ch][i].replace("1", color).replace("0", ".")
    return rows


def center(g, sprite, r):
    put(g, sprite, r, (len(g[0]) - len(sprite[0])) // 2)


def knit(g, sw=SW, sh=SH, seed=7):
    """Render a stitch grid. Rows are chevrons, so colour changes follow the V."""
    rows, cols = len(g), len(g[0])
    h, w = rows * sh, cols * sw
    pal = np.array([PAL[ch] for line in g for ch in line], np.float32).reshape(rows, cols, 3)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    col = np.minimum((x // sw).astype(int), cols - 1)
    u = (x % sw + 0.5) / sw - 0.5            # -.5 .. .5 across the stitch
    rise = sh * 0.62
    yy = y + np.abs(u) * 2 * rise - rise * 0.5
    row = np.clip(np.floor(yy / sh).astype(int), 0, rows - 1)
    v = (yy / sh) % 1.0
    a = np.abs(u) * 2                        # 0 centre .. 1 edge
    arm = np.sin(np.pi * np.clip(a, 0.02, 0.98)) ** 0.42
    body = np.sin(np.pi * np.clip(v, 0.02, 0.98)) ** 0.38
    shade = 0.50 + 0.56 * arm * body
    rng = np.random.default_rng(seed)
    fibre = cv2.GaussianBlur(rng.normal(0, 1, (h, w)).astype(np.float32), (0, 0), 0.9)
    strand = np.sin((v * 3 + a * 0.6) * 2 * np.pi) * 0.028
    lit = shade + strand + fibre * 0.05 - v[...] * 0.05
    img = pal[row, col] * lit[..., None]
    return np.clip(img, 0, 255).astype(np.uint8)


def save_jpg(name, rgb, q=84):
    cv2.imwrite(os.path.join(OUT, name), rgb[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])


def lights(phase):
    g = blank(11)
    for c in range(COLS):  # wire, sagging between bulbs
        k = (c - 0) % 10
        g[2 + [0, 0, 1, 1, 2, 2, 2, 1, 1, 0][k]][c] = "O"
    order = "ryob"
    for n, c in enumerate(range(4, COLS, 10)):
        ch = order[n % 4]
        on = (n + phase) % 2 == 0
        ch = ch if on else ch.upper()
        put(g, ["." + ch + ".", ch * 3, ch * 3, "." + ch + "."], 5, c - 0)
    return g


def main():
    os.makedirs(OUT, exist_ok=True)
    from PIL import Image

    # 1. lights (animated) ---------------------------------------------
    frames = [knit(lights(p)) for p in (0, 1)]
    small = [cv2.resize(f, (COLS * SW, 11 * SH), interpolation=cv2.INTER_AREA) for f in frames]
    # Weight the palette towards the bulbs, or the teal takes every slot.
    bulbs = [f[5 * SH:, (c - 1) * SW:(c + 4) * SW] for f in small for c in range(4, COLS - 6, 10)]
    base = Image.fromarray(np.hstack(bulbs + bulbs[:2])).quantize(128, method=Image.Quantize.MEDIANCUT)
    ims = [Image.fromarray(f).quantize(palette=base, dither=Image.Dither.NONE) for f in small]
    ims[0].save(os.path.join(OUT, "luces.gif"), save_all=True, append_images=ims[1:], duration=900, loop=0, disposal=1)

    # 2. FELIZ NAVIDAD ---------------------------------------------------
    g = blank(20)
    center(g, word("FELIZ"), 1)
    center(g, word("NAVIDAD"), 11)
    save_jpg("feliz.jpg", knit(g))

    # Plain cloth behind the recipient's name (11 rows of HTML cells).
    save_jpg("liso.jpg", knit(blank(11)), 78)

    # 3. deer, trees, hem ------------------------------------------------
    g = blank(28)
    for c in range(COLS):
        g[1][c] = "r" if c % 4 == 2 else "."
        g[2][c] = "r" if c % 4 in (1, 2, 3) else "."
        g[3][c] = "o" if c % 4 == 0 else "r"
    put(g, TREE, 9, 1)
    put(g, DEER, 6, 11)
    put(g, FLAKE, 9, 26)
    put(g, mirror(DEER), 6, 37)
    put(g, mirror(TREE), 9, 51)
    for c in range(COLS):
        g[23][c] = "r"
        g[24][c] = "o" if c % 2 == 0 else "r"
        g[25][c] = "r"
    save_jpg("renos.jpg", knit(g))

    # 4. ribbed hem, top and bottom of the card ---------------------------
    g = [["d" if c % 4 in (2, 3) else "." for c in range(COLS)] for _ in range(4)]
    save_jpg("resorte.jpg", knit(g))

    # 5. cloth for the page: repeats every 24 stitches ----------------------
    P = 24
    g = blank(64, P)
    for c in range(P):
        g[2][c] = "r" if c % 4 == 2 else "."
        g[3][c] = "r" if c % 4 in (1, 2, 3) else "."
        g[4][c] = "o" if c % 4 == 0 else "r"
    put(g, FLAKE, 8, 2)
    put(g, TREE, 6, 14)
    for c in range(P):
        g[21][c] = "o" if c % 4 == 0 else "r"
        g[22][c] = "r" if c % 4 in (1, 2, 3) else "."
        g[23][c] = "r" if c % 4 == 2 else "."
    for r in range(27, 64):
        if r % 6 == 3:
            for c in range(P):
                if (c + (6 if (r // 6) % 2 else 0)) % 12 == 0:
                    g[r][c] = "o"
    save_jpg("tela.jpg", knit(g, 16, 14), 80)
    g = [["d" if r % 4 in (2, 3) else "." for c in range(6)] for r in range(12)]
    save_jpg("vista.jpg", knit(g, 16, 14), 82)

    # Button band for the email: scripts pass the rasterised buttons in.
    pngs = os.environ.get("NAVIDAD_BUTTONS")
    if pngs:
        g = [["d" if r % 4 in (2, 3) else "." for _ in range(60)] for r in range(16)]
        band = knit(g).astype(np.float32)
        for k in range(4):
            b = cv2.imread(os.path.join(pngs, f"b{k + 1}.png"), cv2.IMREAD_UNCHANGED).astype(np.float32)
            a, rgb = b[..., 3:] / 255, b[..., 2::-1]
            y0, x0 = (band.shape[0] - b.shape[0]) // 2 + 4, k * 300 + 35
            view = band[y0:y0 + b.shape[0], x0:x0 + b.shape[1]]
            view[:] = view * (1 - a) + rgb * a
            save_jpg(f"broche-{k + 1}.jpg", band[:, k * 300:(k + 1) * 300].astype(np.uint8), 82)

    # 6. one stitch of shading, laid over the name's table cells ------------
    white = knit([["o"] * 3] * 3)[SH:2 * SH, SW:2 * SW].astype(np.float32).mean(2)
    white /= white.max()
    a = np.clip((1 - white) * 1.0, 0, 0.62)
    rgba = np.zeros((SH, SW, 4), np.uint8)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = 45, 26, 12  # BGR of a deep teal shadow
    rgba[..., 3] = (a * 255).astype(np.uint8)
    cv2.imwrite(os.path.join(OUT, "punto.png"), rgba)

    for f in sorted(os.listdir(OUT)):
        print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, "KB")


if __name__ == "__main__":
    main()
