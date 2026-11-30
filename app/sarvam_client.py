import base64
import binascii
import json
import os

import httpx

STT_URL = "https://api.sarvam.ai/speech-to-text"
TTS_URL = "https://api.sarvam.ai/text-to-speech"
TIMEOUT = 30.0


def _key() -> str:
    return os.environ.get("SARVAM_API_KEY", "").strip()


def _none(reason: str) -> dict:
    return {
        "text": "",
        "detectedLanguage": None,
        "engine": "none",
        "reason": reason,
    }


def _silent(reason: str) -> dict:
    return {"audioBase64": "", "reason": reason}


async def transcribe(audio_base64: str, dictionary: list[str]) -> dict:
    key = _key()
    if not key:
        return _none("key_not_set")
    audio = audio_base64.strip()
    if audio.startswith("data:"):
        audio = audio.split(",", 1)[-1]
    if not audio:
        return _none("empty")
    try:
        wav = base64.b64decode(audio, validate=True)
    except (binascii.Error, ValueError):
        return _none("error")
    if not wav:
        return _none("empty")
    terms = [word[:64] for word in dictionary if word.strip()][:40]
    form = {
        "model": "saaras:v4",
        "mode": "translit",
        "language_code": "unknown",
    }
    if terms:
        form["keyterms"] = json.dumps(terms)
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.post(
                STT_URL,
                headers={"api-subscription-key": key},
                data=form,
                files={"file": ("speech.wav", wav, "audio/wav")},
            )
        if response.status_code != 200:
            return _none("error")
        payload = response.json()
        text = str(payload.get("transcript") or "").strip()
        if not text:
            return _none("empty")
        return {
            "text": text,
            "detectedLanguage": payload.get("language_code"),
            "engine": "server",
            "reason": None,
        }
    except httpx.HTTPError:
        return _none("error")


async def synthesize(text: str) -> dict:
    key = _key()
    if not key:
        return _silent("key_not_set")
    spoken = " ".join(text.split())
    if not spoken:
        return _silent("empty")
    body = {
        "text": spoken[:500],
        "language_code": "hi-IN",
        "model": "bulbul:v4-flash",
        "speaker": "simran_en_customer",
        "pace": 0.9,
        "speech_sample_rate": 22050,
        "output_audio_codec": "wav",
        "enable_preprocessing": True,
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.post(
                TTS_URL,
                headers={
                    "api-subscription-key": key,
                    "Content-Type": "application/json",
                },
                json=body,
            )
        if response.status_code != 200:
            return _silent("error")
        audios = response.json().get("audios") or []
        if not audios or not str(audios[0]).strip():
            return _silent("empty")
        return {"audioBase64": audios[0], "reason": None}
    except httpx.HTTPError:
        return _silent("error")
