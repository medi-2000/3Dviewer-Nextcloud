#!/usr/bin/env python3
"""Offline AI8/EPS preview experiment. Not a web-facing service."""
import argparse
import math
from pathlib import Path
import re
import subprocess
import tempfile

from PIL import Image

MAX_FILE = 32 * 1024 * 1024
MAX_HEADER = 65536
MAX_POINTS = 100000


def bounds(source):
    with source.open("rb") as stream:
        header = stream.read(MAX_HEADER)
    if not header.startswith(b"%!PS-Adobe-"):
        raise ValueError("Expected PostScript Illustrator/EPS")
    if not re.search(rb"^%%Creator:.*Illustrator.*8\.0", header, re.M) and b"EPSF-" not in header.splitlines()[0]:
        raise ValueError("Expected Illustrator 8 or EPS")
    for tag in (b"HiResBoundingBox", b"BoundingBox"):
        match = re.search(rb"^%%" + tag + rb":\s*([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)[ \t]*\r?$", header, re.M)
        if match:
            a = tuple(float(x) for x in match.groups())
            if (all(math.isfinite(x) and abs(x) <= MAX_POINTS for x in a)
                    and 0 < a[2] - a[0] <= MAX_POINTS
                    and 0 < a[3] - a[1] <= MAX_POINTS):
                return a
    raise ValueError("Missing or invalid bounding box")


def render(source, dest, size=512, background="transparent"):
    source, dest = Path(source).resolve(), Path(dest).resolve()
    if source == dest or dest.exists() and source.samefile(dest):
        raise ValueError("Output must not overwrite the source")
    if not 64 <= size <= 1024 or not 0 < source.stat().st_size <= MAX_FILE:
        raise ValueError("Invalid size or source file is too large")
    x0, y0, x1, y1 = bounds(source)
    w, h = x1 - x0, y1 - y0
    # Square canvas at twice output resolution for anti-aliasing; page is centered.
    page = max(w, h) / 0.88
    # Avoid extreme resolutions or render memory consumption.
    dpi = 72 * size * 2 / page
    if not 0.1 <= dpi <= 14400:
        raise ValueError("Unsupported page scale")
    dx, dy = page / 2 - (x0 + x1) / 2, page / 2 - (y0 + y1) / 2
    with tempfile.TemporaryDirectory(prefix="ai8-preview-") as directory:
        raw = Path(directory) / "preview.png"
        command = [
            "gs", "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", "-dFIXEDMEDIA",
            "-sDEVICE=pngalpha", "-dGraphicsAlphaBits=4", "-dTextAlphaBits=4",
            f"-r{dpi:.8f}", f"-dDEVICEWIDTHPOINTS={page:.8f}",
            f"-dDEVICEHEIGHTPOINTS={page:.8f}", f"-sOutputFile={raw}",
            "-c", f"{dx:.8f} {dy:.8f} translate", "-f", str(source),
        ]
        subprocess.run(command, cwd=directory, check=True, timeout=15,
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL)
        with Image.open(raw) as image:
            if image.width > size * 2 + 4 or image.height > size * 2 + 4:
                raise ValueError("Unexpected output dimensions")
            rgba = image.convert("RGBA")
            if not rgba.getbbox():
                raise ValueError("Empty artwork")
            rgba = rgba.resize((size, size), Image.Resampling.LANCZOS)
            if background == "white":
                white = Image.new("RGBA", rgba.size, "white")
                white.alpha_composite(rgba)
                rgba = white.convert("RGB")
            rgba.save(dest, format="PNG")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--size", type=int, default=512)
    parser.add_argument("--background", choices=["transparent", "white"], default="transparent")
    args = parser.parse_args()
    render(args.source, args.output, args.size, args.background)
