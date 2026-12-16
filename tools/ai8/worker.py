#!/usr/bin/env python3
"""Single-job filesystem worker; run only in the isolated container."""
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile
import time

from render_ai8 import MAX_FILE, render

JOB = re.compile(r"^[0-9a-f]{32}-(transparent|white)\.ps$")
TRANSIENT = re.compile(r"^[0-9a-f]{32}-(transparent|white)\.(?:ps|part|png|error|out)$")


def process_one(spool: Path) -> bool:
    for source in sorted(spool.iterdir()):
        match = JOB.fullmatch(source.name)
        if not match:
            continue
        base = source.name[:-3]
        output = spool / (base + ".png")
        pending = spool / (base + ".out")
        error = spool / (base + ".error")
        try:
            # Do not follow symlinks; cap size even if the request changed.
            fd = os.open(source, os.O_RDONLY | os.O_NOFOLLOW)
            with os.fdopen(fd, "rb") as stream:
                info = os.fstat(stream.fileno())
                if not stat.S_ISREG(info.st_mode) or not 0 < info.st_size <= MAX_FILE:
                    raise ValueError("Invalid input")
                with tempfile.TemporaryDirectory(prefix="ai8-job-") as directory:
                    local = Path(directory) / "input.ps"
                    image = Path(directory) / "result.png"
                    with local.open("xb") as target:
                        target.write(stream.read(MAX_FILE + 1))
                    render(local, image, 512, match.group(1))
                    if image.stat().st_size > 1048576:
                        raise ValueError("Oversized PNG")
                    if source.exists():
                        with pending.open("xb") as target, image.open("rb") as result:
                            shutil.copyfileobj(result, target)
                        os.replace(pending, output)
        except Exception:
            if source.exists():
                try:
                    error.touch(exist_ok=False)
                except OSError:
                    pass
        finally:
            source.unlink(missing_ok=True)
            pending.unlink(missing_ok=True)
        return True
    return False


def reap(spool: Path) -> None:
    cutoff = time.time() - 300
    for entry in spool.iterdir():
        if TRANSIENT.fullmatch(entry.name) and entry.lstat().st_mtime < cutoff:
            entry.unlink(missing_ok=True)


def main():
    os.umask(0o077)
    spool = Path("/spool")
    while True:
        try:
            (spool / 'ready').touch()
            reap(spool)
            if not process_one(spool):
                time.sleep(0.1)
        except OSError:
            time.sleep(1)


if __name__ == "__main__":
    main()
