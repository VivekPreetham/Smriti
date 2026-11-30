import base64
import binascii
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.db import (
    LANGUAGES,
    create_patient,
    delete_patient,
    get_patient,
    init_db,
    update_language,
)
from app.wispr_client import transcribe

STATIC = os.path.join(os.path.dirname(__file__), "static")
MAX_AUDIO_CHARS = 8_000_000


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="SMRITI", lifespan=lifespan)


class PatientIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    language: str
    familyPhone: str | None = None


class LanguageIn(BaseModel):
    language: str


class TranscribeIn(BaseModel):
    audioBase64: str
    dictionary: list[str] = Field(default_factory=list)


def _clean_phone(value: str | None) -> str | None:
    if value is None:
        return None
    digits = "".join(ch for ch in value if ch.isdigit())
    if not digits:
        return None
    return digits[:15]


def _check_language(language: str) -> None:
    if language not in LANGUAGES:
        raise HTTPException(status_code=422, detail="Unknown language")


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}


@app.get("/api/config")
def config() -> dict:
    return {"wisprConfigured": bool(os.environ.get("WISPR_API_KEY", "").strip())}


@app.get("/api/patient")
def read_patient() -> dict | None:
    return get_patient()


@app.post("/api/patient", status_code=201)
def add_patient(body: PatientIn) -> dict:
    _check_language(body.language)
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Name is empty")
    created = create_patient(name, body.language, _clean_phone(body.familyPhone))
    if created is None:
        raise HTTPException(status_code=409, detail="Patient already exists")
    return created


@app.patch("/api/patient")
def patch_patient(body: LanguageIn) -> dict:
    _check_language(body.language)
    updated = update_language(body.language)
    if updated is None:
        raise HTTPException(status_code=404, detail="No patient")
    return updated


@app.delete("/api/patient", status_code=204)
def remove_patient() -> None:
    delete_patient()


@app.post("/api/transcribe")
async def transcribe_audio(body: TranscribeIn) -> dict:
    audio = "".join(body.audioBase64.split())
    if "," in audio[:80]:
        audio = audio.split(",", 1)[-1]
    if len(audio) > MAX_AUDIO_CHARS:
        return {
            "text": "",
            "detectedLanguage": None,
            "engine": "none",
            "reason": "error",
        }
    try:
        base64.b64decode(audio, validate=True)
    except (binascii.Error, ValueError):
        return {
            "text": "",
            "detectedLanguage": None,
            "engine": "none",
            "reason": "error",
        }
    words = [word.strip() for word in body.dictionary if word.strip()][:40]
    return await transcribe(audio, words)


@app.get("/")
def index() -> FileResponse:
    return FileResponse(os.path.join(STATIC, "index.html"))


app.mount("/static", StaticFiles(directory=STATIC), name="static")
