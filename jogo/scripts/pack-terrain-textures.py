#!/usr/bin/env python3
"""Packs the Poly Haven 1K JPG maps used by the terrain into the three WebP files per material the game loads.

    pip install pillow
    python3 scripts/pack-terrain-textures.py <folder with the downloaded maps>

The folder must hold `<id>_{diff,nor,ao,rough,disp}.jpg` for every id below (Poly Haven names: `_diff_1k`, `_nor_gl_1k`,
`_ao_1k`, `_rough_1k`, `_disp_1k`). Output goes to public/textures/terrain/:
  <layer>_albedo.webp  sRGB colour
  <layer>_normal.webp  OpenGL tangent-space normal (+Y up)
  <layer>_orh.webp     R = ambient occlusion, G = roughness, B = height
"""
import sys
from pathlib import Path

from PIL import Image

LAYERS = {
    "grass": "leafy_grass",
    "forest": "forrest_ground_01",
    "dirt": "dirt_floor",
    "rock": "rock_face_04",
}
SIZE = 1024

src = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
out = Path(__file__).resolve().parent.parent / "public" / "textures" / "terrain"
out.mkdir(parents=True, exist_ok=True)


def load(path: Path, mode: str) -> Image.Image:
    im = Image.open(path).convert(mode)
    return im if im.size == (SIZE, SIZE) else im.resize((SIZE, SIZE), Image.LANCZOS)


for layer, pid in LAYERS.items():
    load(src / f"{pid}_diff.jpg", "RGB").save(out / f"{layer}_albedo.webp", quality=80, method=6)
    load(src / f"{pid}_nor.jpg", "RGB").save(out / f"{layer}_normal.webp", quality=78, method=6)
    orh = Image.merge("RGB", (load(src / f"{pid}_ao.jpg", "L"), load(src / f"{pid}_rough.jpg", "L"), load(src / f"{pid}_disp.jpg", "L")))
    orh.save(out / f"{layer}_orh.webp", quality=80, method=6)
    print(layer, pid)

total = sum(f.stat().st_size for f in out.glob("*.webp"))
print(f"{total / 1024:.0f} KiB in {out}")
