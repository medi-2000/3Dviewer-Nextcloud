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

## Nextcloud integration (separate worker)

The AI8 provider is separate from SupportedFormats (AI is not a 3D model).
For an installation, build the image from this directory. The worker must run
as UID/GID 33 (or adjust to the actual PHP service account) and share only a
dedicated private spool mounted into the Nextcloud application's persistent
config volume; it must not receive the user files or Nextcloud data directory.

```sh
docker build -t tdv-ai8-worker tools/ai8
docker run -d --name tdv-ai8-worker --restart unless-stopped \
  --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
  --memory 512m --pids-limit 32 --cpus 1 \
  --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --mount type=bind,src=/HOST/PRIVATE/SPOOL,dst=/spool \
  tdv-ai8-worker
```

Set `threedviewer ai8_preview_spool` to the spool's absolute path inside
Nextcloud via occ, and optionally `ai8_preview_background` to `white` (default
transparent). Register `OCA\\ThreeDViewer\\Preview\\Ai8PreviewProvider` in
the existing enabledPreviewProviders array without replacing other entries.
Map `.ai8` to application/x-ai8, and retain valid existing .ai/.eps MIME
mappings. Existing files of these extensions may require a targeted MIME
filecache update; never clear the global preview cache. The app caches an
AI8 preview per file ID, original ETag and background in its ThumbnailService.
The spool contains only temporary job copies and is separately cleaned by
the worker. No original file is modified.
