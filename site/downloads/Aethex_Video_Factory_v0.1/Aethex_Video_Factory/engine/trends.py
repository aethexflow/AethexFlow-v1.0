from __future__ import annotations
import datetime as dt, re, math, requests, feedparser
from urllib.parse import quote
from .llm import generate_json, ollama_available

UA = {"User-Agent": "Mozilla/5.0 AethexVideoFactory/1.0"}

FINANCE_SEEDS = [
    "personal finance", "investing", "wealth building", "retirement",
    "money habits", "ETFs", "stocks", "interest rates", "inflation",
    "credit cards", "mortgages", "side income", "taxes", "budgeting"
]

def google_news(query="personal finance OR investing OR wealth", geo="US", limit=30):
    url = f"https://news.google.com/rss/search?q={quote(query + ' when:2d')}&hl=en-US&gl={geo}&ceid={geo}:en"
    feed = feedparser.parse(url, request_headers=UA)
    items = []
    for e in feed.entries[:limit]:
        items.append({
            "title": re.sub(r"\s+-\s+[^-]+$", "", e.get("title","")).strip(),
            "source": e.get("source", {}).get("title", "Google News"),
            "url": e.get("link",""),
            "published": e.get("published","")
        })
    return items

def google_trends_rss(geo="US", limit=25):
    url = f"https://trends.google.com/trending/rss?geo={geo}"
    feed = feedparser.parse(url, request_headers=UA)
    out = []
    for e in feed.entries[:limit]:
        out.append({"title": e.get("title",""), "url": e.get("link",""), "source":"Google Trends"})
    return out

def youtube_search(query: str, limit=12):
    try:
        import yt_dlp
        opts = {
            "quiet": True, "skip_download": True, "extract_flat": True,
            "playlistend": limit, "noplaylist": True
        }
        with yt_dlp.YoutubeDL(opts) as ydl:
            data = ydl.extract_info(f"ytsearchdate{limit}:{query}", download=False)
        out = []
        for e in data.get("entries", []):
            out.append({
                "title": e.get("title",""),
                "view_count": int(e.get("view_count") or 0),
                "channel": e.get("channel") or e.get("uploader") or "",
                "url": e.get("url") or e.get("webpage_url") or "",
                "source": "YouTube"
            })
        return out
    except Exception:
        return []

def scan(niche="personal finance and wealth building", geo="US"):
    news = google_news(niche, geo=geo)
    trends = google_trends_rss(geo=geo)
    yt = youtube_search(niche, limit=15)
    return {"niche": niche, "geo": geo, "news": news, "trends": trends, "youtube": yt}

def suggest_five(scan_data, model="qwen3:4b"):
    evidence = []
    for x in scan_data.get("news", [])[:20]:
        evidence.append(f"NEWS: {x['title']}")
    for x in scan_data.get("trends", [])[:20]:
        evidence.append(f"TREND: {x['title']}")
    for x in scan_data.get("youtube", [])[:15]:
        evidence.append(f"YOUTUBE: {x['title']} | views={x.get('view_count',0)}")
    ev = "\n".join(evidence)

    if ollama_available():
        prompt = f"""
You are a senior YouTube finance content strategist.
Niche: {scan_data['niche']}
Market: {scan_data['geo']}

Fresh signals:
{ev}

Return EXACTLY 5 commercially useful long-form YouTube video ideas as JSON:
{{
  "ideas": [
    {{
      "title": "...",
      "hook": "...",
      "why_now": "...",
      "viewer_promise": "...",
      "score": 0-100,
      "risk_note": "accuracy/compliance note if needed",
      "keywords": ["...", "..."]
    }}
  ]
}}

Rules:
- Do not copy source titles.
- Prefer topics with a clear curiosity gap and evergreen value plus a current hook.
- Avoid guaranteed-return claims and personalized financial advice.
- Every idea must be materially different.
"""
        obj = generate_json(prompt, model=model)
        ideas = obj.get("ideas", obj if isinstance(obj, list) else [])
        return ideas[:5]

    # Offline fallback: still returns useful ideas, but without LLM synthesis.
    candidates = [x["title"] for x in scan_data.get("news", [])[:5]]
    defaults = [
        "7 Money Rules That Quietly Build Wealth",
        "What High Interest Rates Really Do to Your Money",
        "The Simple ETF Strategy Most Beginners Overcomplicate",
        "Why Lifestyle Inflation Keeps Smart People Broke",
        "How to Build a 12-Month Financial Reset Plan",
    ]
    titles = (candidates + defaults)[:5]
    return [
        {
            "title": t, "hook": "Open with a surprising consequence or misconception.",
            "why_now": "Selected from current signals or evergreen finance demand.",
            "viewer_promise": "A clear, practical explanation with actionable takeaways.",
            "score": max(70, 92-i*4), "risk_note": "Verify all factual/market claims before publishing.",
            "keywords": [scan_data["niche"], "money", "wealth"]
        }
        for i, t in enumerate(titles)
    ]
