from pathlib import Path
import json, re, subprocess, shutil, time

def slugify(text: str) -> str:
    text = re.sub(r"[^a-zA-Z0-9\s_-]", "", text).strip().lower()
    return re.sub(r"[\s_-]+", "-", text)[:80] or f"video-{int(time.time())}"

def ensure_dir(path):
    p = Path(path)
    p.mkdir(parents=True, exist_ok=True)
    return p

def run(cmd, cwd=None):
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError((p.stderr or p.stdout or "Command failed").strip())
    return p.stdout

def has_cmd(name: str) -> bool:
    return shutil.which(name) is not None

def write_json(path, obj):
    Path(path).write_text(json.dumps(obj, indent=2, ensure_ascii=False), encoding="utf-8")

def clean_json_text(text: str):
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    m = re.search(r"(\{.*\}|\[.*\])", text, re.S)
    return m.group(1) if m else text
