from __future__ import annotations
from pathlib import Path
import requests, re, time
from urllib.parse import quote
from .utils import ensure_dir

UA={"User-Agent":"AethexVideoFactory/1.0 (local creator tool)"}

def commons_image(query: str, out_dir: str, index=0):
    """Fetch one Wikimedia Commons image and return local path + attribution metadata."""
    api="https://commons.wikimedia.org/w/api.php"
    params={
        "action":"query","format":"json","generator":"search","gsrsearch":query,
        "gsrnamespace":6,"gsrlimit":5,
        "prop":"imageinfo","iiprop":"url|extmetadata"
    }
    data=requests.get(api, params=params, headers=UA, timeout=20).json()
    pages=list(data.get("query",{}).get("pages",{}).values())
    if not pages:
        return None, None
    page=pages[min(index, len(pages)-1)]
    info=(page.get("imageinfo") or [{}])[0]
    url=info.get("thumburl") or info.get("url")
    if not url:
        return None, None
    ext=Path(url.split("?")[0]).suffix.lower()
    if ext not in [".jpg",".jpeg",".png",".webp"]:
        return None, None
    out=ensure_dir(out_dir)/f"commons_{abs(hash(query))%10**9}{ext}"
    r=requests.get(url, headers=UA, timeout=30)
    r.raise_for_status()
    out.write_bytes(r.content)
    meta=info.get("extmetadata",{})
    credit={
        "query":query,
        "source_page": info.get("descriptionurl",""),
        "artist": (meta.get("Artist") or {}).get("value",""),
        "license": (meta.get("LicenseShortName") or {}).get("value",""),
        "license_url": (meta.get("LicenseUrl") or {}).get("value",""),
        "title": page.get("title",""),
    }
    return str(out), credit
