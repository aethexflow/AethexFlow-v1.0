from __future__ import annotations
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter
import textwrap, math, wave, subprocess, shutil, os, json
from .utils import ensure_dir, has_cmd, run, write_json

def _font(size, bold=False):
    candidates = [
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for p in candidates:
        if Path(p).exists():
            return ImageFont.truetype(p, size=size)
    return ImageFont.load_default()

def audio_duration(path):
    import soundfile as sf
    data, sr = sf.read(path)
    return len(data) / sr

def make_scene_image(out_path, size, title, body, presenter_path=None, bg_path=None, vertical=False):
    W,H=size
    base=Image.new("RGB", size, (248,249,251))
    draw=ImageDraw.Draw(base)
    # top rule / brand accent
    draw.rectangle([0,0,W,max(8,H//120)], fill=(210,24,36))
    # subtle finance graph
    pts=[]
    for i in range(9):
        x=int(W*0.06+i*W*0.11)
        y=int(H*(0.70 - 0.03*i + 0.025*math.sin(i*1.6)))
        pts.append((x,y))
    draw.line(pts, fill=(215,220,227), width=max(2,W//500))
    for x,y in pts:
        r=max(3,W//250); draw.ellipse([x-r,y-r,x+r,y+r], fill=(210,24,36))

    if bg_path and Path(bg_path).exists():
        try:
            bg=Image.open(bg_path).convert("RGB")
            bg=ImageOps.fit(bg, (int(W*0.44), int(H*0.46)))
            bg=bg.filter(ImageFilter.GaussianBlur(radius=0.2))
            x=int(W*0.53); y=int(H*0.10)
            base.paste(bg,(x,y))
        except Exception:
            pass

    if presenter_path and Path(presenter_path).exists():
        try:
            pr=Image.open(presenter_path).convert("RGBA")
            pr.thumbnail((int(W*0.34), int(H*0.58)))
            px=W-pr.width-int(W*0.04)
            py=H-pr.height-int(H*0.02)
            base.paste(pr,(px,py),pr)
        except Exception:
            pass

    draw=ImageDraw.Draw(base)
    title_font=_font(max(34, int(W*0.038)), True)
    body_font=_font(max(24, int(W*0.025)), False)
    small_font=_font(max(18, int(W*0.016)), True)
    max_chars=28 if vertical else 38
    tx=int(W*0.06); ty=int(H*0.12)
    tlines=textwrap.wrap((title or "").strip(), width=max_chars)[:3]
    for line in tlines:
        draw.text((tx,ty), line, font=title_font, fill=(17,24,39))
        ty += int(title_font.size*1.12)
    ty += int(H*0.025)
    blines=textwrap.wrap((body or "").strip(), width=32 if vertical else 54)[:5]
    for line in blines:
        draw.text((tx,ty), line, font=body_font, fill=(60,67,78))
        ty += int(body_font.size*1.25)
    draw.text((int(W*0.06), int(H*0.91)), "AETHEX VIDEO FACTORY", font=small_font, fill=(110,116,126))
    base.save(out_path, quality=94)
    return str(out_path)

def render_slideshow(scene_images, audio_path, out_mp4, size=(1920,1080), fps=30):
    if not has_cmd("ffmpeg"):
        raise RuntimeError("FFmpeg is not installed or not on PATH.")
    dur=audio_duration(audio_path)
    n=max(1,len(scene_images))
    per=dur/n
    work=Path(out_mp4).parent/"_render"
    ensure_dir(work)
    concat=work/"concat.txt"
    lines=[]
    for img in scene_images:
        lines += [f"file '{Path(img).as_posix()}'", f"duration {per:.4f}"]
    lines.append(f"file '{Path(scene_images[-1]).as_posix()}'")
    concat.write_text("\n".join(lines),encoding="utf-8")
    cmd=[
        "ffmpeg","-y","-f","concat","-safe","0","-i",str(concat),
        "-i",str(audio_path),
        "-vf",f"scale={size[0]}:{size[1]},fps={fps},format=yuv420p",
        "-c:v","libx264","-preset","veryfast","-crf","20","-c:a","aac","-b:a","192k",
        "-shortest",str(out_mp4)
    ]
    run(cmd)
    return str(out_mp4)
