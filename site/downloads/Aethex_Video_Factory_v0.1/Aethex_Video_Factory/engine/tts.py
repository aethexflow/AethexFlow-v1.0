from pathlib import Path
import numpy as np

def kokoro_tts(text: str, out_wav: str, voice="am_michael", speed=1.0, lang="a"):
    from kokoro import KPipeline
    import soundfile as sf
    pipeline = KPipeline(lang_code=lang)
    chunks = []
    for result in pipeline(text, voice=voice, speed=speed, split_pattern=r"\n+"):
        audio = getattr(result, "audio", None)
        if audio is None and isinstance(result, tuple) and len(result) >= 3:
            audio = result[2]
        if audio is not None:
            if hasattr(audio, "detach"):
                audio = audio.detach().cpu().numpy()
            chunks.append(np.asarray(audio, dtype=np.float32))
    if not chunks:
        raise RuntimeError("Kokoro produced no audio.")
    audio = np.concatenate(chunks)
    sf.write(out_wav, audio, 24000)
    return out_wav

def sapi_fallback(text: str, out_wav: str, rate=175):
    import pyttsx3
    e = pyttsx3.init()
    e.setProperty("rate", rate)
    e.save_to_file(text, out_wav)
    e.runAndWait()
    return out_wav

def synthesize(text, out_wav, voice="am_michael", speed=1.0):
    try:
        return kokoro_tts(text, out_wav, voice=voice, speed=speed)
    except Exception as first:
        try:
            return sapi_fallback(text, out_wav)
        except Exception:
            raise RuntimeError(f"TTS failed. Kokoro error: {first}")
