from __future__ import annotations
import math, json, re
from .llm import generate, generate_json, ollama_available

def target_words(minutes: float):
    return max(80, int(minutes * 145))

def build_script(title, hook, minutes, model="qwen3:4b", tone="clear, credible, conversational"):
    words = target_words(minutes)
    if not ollama_available():
        raise RuntimeError("Ollama is not running. Start Ollama and pull qwen3:4b, then retry.")
    prompt = f"""
Write a complete YouTube script for a finance/wealth education channel.

TITLE: {title}
HOOK IDEA: {hook}
TARGET LENGTH: {minutes:.1f} minutes
TARGET WORD COUNT: about {words} words
TONE: {tone}

Requirements:
- The first 15 seconds must create curiosity without clickbait dishonesty.
- Use pattern interrupts every 30-60 seconds: question, contrast, mini-example, number, or visual cue.
- Explain jargon simply.
- No fake statistics, fabricated studies, or invented quotes.
- If a claim requires current data, mark it [VERIFY CURRENT DATA] instead of inventing a number.
- Avoid individualized financial advice; frame content as education.
- Include a natural CTA near the end, not in the opening.
- Do not mention that an AI wrote it.
- Return plain narration only, with scene cues on separate lines in [VISUAL: ...] format.
"""
    return generate(prompt, model=model, temperature=0.72)

def scene_plan(script, title, model="qwen3:4b"):
    if not ollama_available():
        # fallback split by paragraphs
        parts = [p.strip() for p in re.split(r"\n\s*\n", script) if p.strip()]
        return [{"narration": p, "visual_query": title, "layout":"headline", "presenter": i%3==0} for i,p in enumerate(parts)]
    prompt = f"""
Convert this YouTube script into a scene plan.
Return valid JSON only:
{{"scenes":[
  {{
    "narration":"exact narration chunk",
    "on_screen_text":"max 9 words",
    "visual_query":"2-5 word search phrase for a legally reusable supporting image",
    "layout":"headline|split|number|quote|chart|presenter",
    "presenter": true
  }}
]}}
Make scenes roughly 8-20 seconds each. Use presenter=true for about 25-35% of scenes.
TITLE: {title}
SCRIPT:
{script}
"""
    obj = generate_json(prompt, model=model, temperature=0.2)
    return obj.get("scenes", [])

def shorts_from_script(script, title, count=3, model="qwen3:4b"):
    if not ollama_available():
        return []
    prompt = f"""
Create {count} standalone YouTube Shorts scripts from the strongest ideas in this long-form script.
Each Short must be 35-55 seconds, self-contained, fast, factual, and end cleanly.
Do NOT say "from the full video".
Return JSON:
{{"shorts":[{{"title":"...", "hook":"...", "script":"...", "caption":"..."}}]}}
LONG VIDEO TITLE: {title}
SCRIPT:
{script}
"""
    obj = generate_json(prompt, model=model, temperature=0.55)
    return obj.get("shorts", [])[:count]
