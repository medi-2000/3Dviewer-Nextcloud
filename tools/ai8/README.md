# AI8 / EPS offline prototype

This is **not** registered as a Nextcloud preview provider yet. Illustrator 8 writes
PostScript, often with artwork at negative coordinates. Ghostscript's default
page clips those coordinates. Use DSC bounds, a square page, and an explicit
translation before rendering. Output is antialiased, centered and supports
transparent or white background. No modification of source files.

Requires Python 3, Pillow, and a maintained Ghostscript release.

```sh
python tools/ai8/render_ai8.py drawing.ai preview.png --size 512
python -m unittest discover -s tools/ai8 -v
```

The prototype recognizes explicit Illustrator 8 PS and EPS with a valid header
bounding box; paths that are stroked but not filled render correctly.
Non-painting paths, invalid/missing bounds and other AI variants are not supported.

Before a server-facing integration, a dedicated restricted worker/container with
no network, read-only inputs, CPU/memory/output limits, concurrency limits,
patched Ghostscript and a controlled temporary directory is required. Nextcloud
provider registration, permissions, MIME handling for AI/AI8/EPS, and per-file
ETag cache tests remain to be implemented. Do not execute arbitrary uploaded
PostScript inside the Nextcloud application's normal security context.
