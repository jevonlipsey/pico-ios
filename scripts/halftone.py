"""Draws src/assets/halftone.png: square dots that get smaller and fainter.

One pixel in it is 2 px on screen, see .bg-screen in src/style.css.
Run with: python3 scripts/halftone.py
"""
import struct
import zlib

CELL, PITCH, ROWS = 8, 4, 32
WIDTH, HEIGHT = CELL, PITCH * ROWS
COLOR = (255, 0, 77)

pixels = [[(0, 0, 0, 0)] * WIDTH for _ in range(HEIGHT)]
for row in range(ROWS):
    done = row / ROWS
    size = 3 if done < 0.3 else 2 if done < 0.68 else 1
    alpha = round(25 * (1 - done) ** 0.7) + 5
    left = CELL // 2 if row % 2 else 0
    for y in range(size):
        for x in range(size):
            pixels[row * PITCH + y][(left + x) % WIDTH] = (*COLOR, alpha)


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


raw = b"".join(b"\0" + b"".join(bytes(pixel) for pixel in line) for line in pixels)
with open("src/assets/halftone.png", "wb") as file:
    file.write(b"\x89PNG\r\n\x1a\n")
    file.write(chunk(b"IHDR", struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 6, 0, 0, 0)))
    file.write(chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
