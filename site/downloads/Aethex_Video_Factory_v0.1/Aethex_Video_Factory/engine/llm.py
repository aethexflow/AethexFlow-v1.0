import json, requests
from .utils import clean_json_text

OLLAMA_URL = "http://127.0.0.1:11434/api/generate"

def ollama_available(timeout=1.5):
    try:
        r = requests.get("http://127.0.0.1:11434/api/tags", timeout=timeout)
        return r.ok
    except Exception:
        return False

def generate(prompt: str, model="qwen3:4b", temperature=0.7, json_mode=False, timeout=900):
    payload = {
        "model": model,
        "prompt": prompt,
        "stream": False,
        "options": {"temperature": temperature},
    }
    if json_mode:
        payload["format"] = "json"
    r = requests.post(OLLAMA_URL, json=payload, timeout=timeout)
    r.raise_for_status()
    return r.json()["response"].strip()

def generate_json(prompt: str, model="qwen3:4b", temperature=0.3):
    raw = generate(prompt, model=model, temperature=temperature, json_mode=True)
    return json.loads(clean_json_text(raw))
