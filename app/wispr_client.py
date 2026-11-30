import os

import httpx

WISPR_URL = "https://platform-api.wisprflow.ai/api/v1/dash/api"
TIMEOUT = 30.0


def _none(reason: str) -> dict:
    return {
        "text": "",
        "detectedLanguage": None,
        "engine": "none",
        "reason": reason,
    }


def _payload(audio: str, dictionary: list[str], include_context: bool) -> dict:
    body: dict = {
        "audio": audio,
        "language": ["hi", "en"],
        "properties": {
            "language": "hi",
            "app_type": "ai",
            "dictionary": dictionary,
        },
    }
    if include_context:
        body["context"] = {
            "app": {"type": "ai", "name": "SMRITI"},
            "dictionary_context": dictionary,
        }
    return body


async def _post(client: httpx.AsyncClient, key: str, body: dict) -> httpx.Response:
    return await client.post(
        WISPR_URL,
        json=body,
        headers={"Authorization": f"Bearer {key}"},
    )


def _from_response(response: httpx.Response) -> dict | None:
    if response.status_code != 200:
        return None
    data = response.json()
    text = str(data.get("text") or "").strip()
    if not text:
        return _none("empty")
    detected = data.get("detected_language")
    return {
        "text": text,
        "detectedLanguage": detected,
        "engine": "wispr",
        "reason": None,
    }


async def transcribe(audio_base64: str, dictionary: list[str]) -> dict:
    key = os.environ.get("WISPR_API_KEY", "").strip()
    if not key:
        return _none("key_not_set")
    audio = audio_base64.strip()
    if audio.startswith("data:"):
        audio = audio.split(",", 1)[-1]
    if not audio:
        return _none("empty")

    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            full = await _post(client, key, _payload(audio, dictionary, True))
            if full.status_code == 400:
                # Public docs disagree on context vs properties. Retry the older shape.
                full = await _post(client, key, _payload(audio, dictionary, False))
            parsed = _from_response(full)
            if parsed is not None:
                return parsed
            if full.status_code != 200:
                return _none("error")
            return _none("empty")
    except httpx.HTTPError:
        return _none("error")
