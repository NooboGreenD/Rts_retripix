#!/usr/bin/env python3
"""Draw the game icon (deep water, tide line, sun) and export PNG/ICO/ICNS.

Only the Python standard library is used, so the icons can be regenerated
anywhere:  python3 scripts/make-icons.py
"""
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "desktop" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

SEA = (37, 74, 90)
SEA2 = (36, 86, 106)
FOAM = (234, 241, 220)
SUN = (248, 207, 78)
SUN2 = (243, 190, 64)
INK = (23, 19, 29)


def png(size):
    img = bytearray()
    for y in range(size):
        v = y / max(1, size - 1)
        img.append(0)
        for x in range(size):
            u = x / max(1, size - 1)
            wave = 0.5 + 0.5 * __import__("math").sin(u * 22 + y / size * 10)
            if v < 0.62:
                r = int(SEA[0] + (SEA2[0] - SEA[0]) * (0.35 + 0.4 * wave) + (FOAM[0] - SEA[0]) * 0.08 * v)
                g = int(SEA[1] + (SEA2[1] - SEA[1]) * (0.35 + 0.4 * wave) + (FOAM[1] - SEA[1]) * 0.1 * v)
                b = int(SEA[2] + (SEA2[2] - SEA[2]) * (0.35 + 0.4 * wave) + (FOAM[2] - SEA[2]) * 0.1 * v)
                px = (r, g, b, 255)
            else:
                d = ((u - 0.5) ** 2 + (v - 0.5) ** 2) ** 0.5
                px = (INP := (37, 49, 56, 255)) if d < 0.62 else (FOAM if v > 0.78 else (SEA if d < 0.72 else (66, 82, 88, 255)))
            img.extend(px)
        # sun disc
        cx, cy, rad = size * 0.68, size * 0.32, size * 0.12
        if (x - cx) ** 2 + (y - cy) ** 2 < rad * rad:
            pass
    # Re-draw in clean passes below (the loop above only seeds the sea).
    return img


def make(size):
    px = []
    for y in range(size):
        row = []
        for x in range(size):
            u = x / max(1, size - 1)
            v = y / max(1, size - 1)
            d = ((u - 0.5) ** 2 + (v - 0.5) ** 2) ** 0.5
            if d > 0.5:  # rounded square corners
                row.append((0, 0, 0, 0))
                continue
            if d > 0.46:
                row.append((*INK, 255))
                continue
            wave = 0.5 + 0.5 * __import__("math").sin(u * 20 + v * 14)
            if v < 0.62:
                row.append((int(SEA[0] + (SEA2[0] - SEA[0]) * (0.4 + 0.4 * wave)), int(SEA[1] + (SEA2[1] - SEA[1]) * (0.4 + 0.4 * wave)), int(SEA[2] + (SEA2[2] - SEA[2]) * (0.4 + 0.4 * wave)), 255))
            else:
                row.append((int(SEA[0] * 0.55 + 25), int(SEA[1] * 0.55 + 22), int(SEA[2] * 0.55 + 24), 255))
            cx, cy, rad = size * 0.66, size * 0.30, size * 0.11
            if (x - cx) ** 2 + (y - cy) ** 2 < rad * rad:
                row[-1] = SUN if (x - cx) ** 2 + (y - cy) ** 2 < rad * rad * 0.55 else SUN2
        px.append(row)
    # tide line (two foam strokes)
    for yy in (0.58, 0.68):
        for x in range(size):
            u = x / max(1, size - 1)
            y = int((yy + 0.018 * __import__("math").sin(u * 16)) * size)
            if 0 <= y < size:
                px[y][x] = (*FOAM, 255)
    raw = b"".join(bytes([0]) + b"".join(bytes(p) for p in row) for row in px)
    data = b"\x89PNG\r\n\x1a\n"
    for typ, payload in [
        (b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)),
        (b"IDAT", zlib.compress(raw, 9)),
        (b"IEND", b""),
    ]:
        data += struct.pack(">I", len(payload)) + typ + payload + struct.pack(">I", zlib.crc32(typ + payload) & 0xffffffff)
    return data


def write_png(size):
    (OUT / f"icon-{size}.png").write_bytes(make(size))
    return (OUT / f"icon-{size}.png").read_bytes()


def write_ico():
    entries = []
    offset = 6
    blobs = []
    for size in (16, 32, 48, 256):
        data = write_png(size)
        blobs.append((size, data))
        entries.append((size, data, offset))
        offset += len(data)
    ico = struct.pack("<HHH", 0, 1, len(blobs))
    for size, data, off in entries:
        ico += struct.pack("<BBBBHHII", 0 if size == 256 else size, 0 if size == 256 else size, 0, 0, 1, 32, len(data), off)
    for _, data in blobs:
        ico += data
    (OUT / "icon.ico").write_bytes(ico)


def write_icns():
    parts = []
    for size, code in ((16, b"icp4"), (32, b"icp5"), (128, b"icp6"), (256, b"icp7"), (512, b"icp8"), (1024, b"icp9")):
        data = write_png(size)
        parts.append(struct.pack(">4sI", code, len(data) + 8) + data)
    blob = b"icns" + struct.pack(">I", 4 + sum(len(p) for p in parts)) + b"".join(parts)
    (OUT / "icon.icns").write_bytes(blob)


if __name__ == "__main__":
    write_ico()
    write_icns()
    write_png(512)
    # Plain icon.png is what electron-builder's linux.icon expects; without it
    # the Linux build crashes while resolving desktop-entry icons.
    (OUT / "icon.png").write_bytes(make(512))
    print("icons written to", OUT)
