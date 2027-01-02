#!/usr/bin/env python3
"""Generate Fitboii's PNG install icons using only the Python standard library."""
from pathlib import Path
import struct
import zlib

PUBLIC = Path(__file__).resolve().parents[1] / "public"
BACKGROUND = (15, 27, 51, 255)
TEAL = (20, 184, 166, 255)
LIGHT = (94, 234, 212, 255)


def chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def write_icon(size: int, destination: Path) -> None:
    pixels = [[BACKGROUND for _ in range(size)] for _ in range(size)]

    def rect(x: int, y: int, width: int, height: int, color: tuple[int, int, int, int]) -> None:
        scale = size / 512
        x0, y0 = round(x * scale), round(y * scale)
        x1, y1 = round((x + width) * scale), round((y + height) * scale)
        for row in range(max(0, y0), min(size, y1)):
            for column in range(max(0, x0), min(size, x1)):
                pixels[row][column] = color

    rect(96, 236, 320, 40, TEAL)
    rect(96, 156, 56, 200, TEAL)
    rect(360, 156, 56, 200, TEAL)
    rect(48, 196, 40, 120, LIGHT)
    rect(424, 196, 40, 120, LIGHT)

    raw = b"".join(b"\x00" + b"".join(bytes(pixel) for pixel in row) for row in pixels)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, level=9))
    png += chunk(b"IEND", b"")
    destination.write_bytes(png)


for icon_size, name in [(192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png")]:
    write_icon(icon_size, PUBLIC / name)
    print(f"Wrote {name}")
