#!/usr/bin/env python3
"""Encode a sequence of PNG frames into a 640x400 Animated WebP."""

import json
import sys
from pathlib import Path
from PIL import Image


def main() -> None:
    if len(sys.argv) != 2:
        print("Usage: encode-animated-webp.py <manifest.json>", file=sys.stderr)
        sys.exit(2)

    manifest = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    out_path = Path(manifest["output"])
    width = int(manifest.get("width", 640))
    height = int(manifest.get("height", 400))
    quality = int(manifest.get("quality", 80))
    method = int(manifest.get("method", 4))

    frames = []
    durations = []
    for entry in manifest["frames"]:
        img = Image.open(entry["path"]).convert("RGB")
        if img.size != (width, height):
            img = img.resize((width, height), Image.Resampling.LANCZOS)
        frames.append(img)
        durations.append(int(entry["duration"]))

    if not frames:
        raise ValueError("No frames provided")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(
        out_path,
        format="WEBP",
        save_all=True,
        append_images=frames[1:],
        duration=durations,
        loop=0,
        quality=quality,
        method=method,
    )
    print(f"encoded {out_path} ({out_path.stat().st_size} bytes, {len(frames)} frames)")


if __name__ == "__main__":
    main()
