from __future__ import annotations
from pathlib import Path
import re, json, shutil
from .utils import ensure_dir, slugify, write_json
from .scriptwriter import build_script, scene_plan, shorts_from_script
from .tts import synthesize
from .media import commons_image
from .render import make_scene_image, render_slideshow

def narration_only(script):
    lines=[]
    for ln in script.splitlines():
        if re.match(r"^\s*\[VISUAL:", ln, flags=re.I):
            continue
        lines.append(ln)
    return "\n".join(lines).strip()

def make_video_package(
    idea, minutes, model="qwen3:4b", voice="am_michael", shorts_count=3,
    presenter_path=None, use_commons=True, output_root="outputs"
):
    title=idea["title"]
    folder=ensure_dir(Path(output_root)/slugify(title))
    script=build_script(title, idea.get("hook",""), minutes, model=model)
    (folder/"script.txt").write_text(script,encoding="utf-8")

    scenes=scene_plan(script,title,model=model)
    if not scenes:
        raise RuntimeError("No scenes generated.")
    write_json(folder/"scene_plan.json", scenes)

    narration=narration_only(script)
    voice_path=str(folder/"voice.wav")
    synthesize(narration, voice_path, voice=voice)

    media_dir=ensure_dir(folder/"media")
    scene_dir=ensure_dir(folder/"scenes")
    credits=[]
    imgs=[]
    for i,s in enumerate(scenes):
        bg=None
        if use_commons and i < 12:
            try:
                bg, credit=commons_image(s.get("visual_query") or title, str(media_dir))
                if credit: credits.append(credit)
            except Exception:
                bg=None
        img=scene_dir/f"{i:03d}.jpg"
        make_scene_image(
            img,(1920,1080),
            s.get("on_screen_text") or title,
            s.get("narration","")[:220],
            presenter_path=presenter_path if s.get("presenter") else None,
            bg_path=bg
        )
        imgs.append(str(img))
    long_mp4=render_slideshow(imgs, voice_path, str(folder/"long_video.mp4"), (1920,1080))

    shorts=shorts_from_script(script,title,count=shorts_count,model=model)
    shorts_dir=ensure_dir(folder/"shorts")
    for j,sh in enumerate(shorts,1):
        svoice=str(shorts_dir/f"short_{j}.wav")
        synthesize(sh["script"], svoice, voice=voice)
        # 4 visual cards for each short
        chunks=[x.strip() for x in re.split(r"(?<=[.!?])\s+", sh["script"]) if x.strip()]
        if not chunks: chunks=[sh["script"]]
        cards=[]
        step=max(1,len(chunks)//4)
        groups=[" ".join(chunks[i:i+step]) for i in range(0,len(chunks),step)][:4]
        for k,g in enumerate(groups):
            p=shorts_dir/f"short_{j}_{k}.jpg"
            make_scene_image(p,(1080,1920),sh["hook"] if k==0 else sh["title"],g[:220],presenter_path=presenter_path,vertical=True)
            cards.append(str(p))
        render_slideshow(cards,svoice,str(shorts_dir/f"short_{j}.mp4"),(1080,1920))

    metadata={
        "title":title,
        "hook":idea.get("hook",""),
        "duration_target_minutes":minutes,
        "voice":voice,
        "shorts":shorts,
        "source_note":"Trend/news inputs are idea signals only. Verify factual claims before publication.",
        "credits":credits
    }
    write_json(folder/"package.json",metadata)
    write_json(folder/"media_credits.json",credits)

    return {
        "folder":str(folder),
        "long_video":long_mp4,
        "script":str(folder/"script.txt"),
        "shorts":[str(x) for x in sorted(shorts_dir.glob("short_*.mp4"))],
        "metadata":str(folder/"package.json")
    }
