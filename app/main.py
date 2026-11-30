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
    add_alert,
    add_card,
    add_dose,
    add_medicine,
    create_patient,
    delete_patient,
    family_view,
    get_patient,
    init_db,
    list_cards,
    list_medicines,
    set_dose_reason,
    set_visit_day,
    update_language,
)
from app.sarvam_client import synthesize
from app.sarvam_client import transcribe as hear
from app.understand import VISIT_DAYS, emergency_meaning, understand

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


class SpeakIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class EmergencyIn(BaseModel):
    text: str = Field(min_length=1, max_length=400)


class ParseIn(BaseModel):
    text: str = Field(min_length=1, max_length=400)
    pending: str | None = None
    draft: dict | None = None


class CardIn(BaseModel):
    kind: str
    summary: str = Field(min_length=1, max_length=200)


class VisitIn(BaseModel):
    visitDay: str = Field(min_length=1, max_length=40)


class MedicineIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    when: str = Field(default="", max_length=40)
    dose: str = Field(default="", max_length=40)
    stockDays: int | None = Field(default=None, ge=0, le=30)


class DoseIn(BaseModel):
    medicineId: int
    status: str
    reason: str = Field(default="", max_length=200)


class ReasonIn(BaseModel):
    reason: str = Field(min_length=1, max_length=200)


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
    return {"speechReady": bool(os.environ.get("SARVAM_API_KEY", "").strip())}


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


@app.get("/api/cards")
def read_cards() -> list[dict]:
    return list_cards()


@app.post("/api/cards", status_code=201)
def create_card(body: CardIn) -> dict:
    if body.kind not in ("symptom", "question"):
        raise HTTPException(status_code=422, detail="Unknown card")
    created = add_card(body.kind, body.summary.strip())
    if created is None:
        raise HTTPException(status_code=404, detail="No patient")
    return created


@app.post("/api/emergency")
def raise_emergency(body: EmergencyIn) -> dict:
    meaning = emergency_meaning(body.text)
    if not meaning:
        return {"matched": False, "meaning": "", "alerted": False, "say": ""}
    saved = add_alert(meaning)
    return {
        "matched": True,
        "meaning": meaning,
        "alerted": bool(saved and saved["alerted"]),
        "say": "Abhi 108 par call kijiye.",
    }


@app.post("/api/parse")
def parse_speech(body: ParseIn) -> dict:
    allowed = ("severity", "duration", "visit", "medname", "medtime")
    pending = body.pending if body.pending in allowed else None
    return understand(body.text, pending, body.draft)


@app.patch("/api/patient/visit")
def patch_visit(body: VisitIn) -> dict:
    if body.visitDay not in VISIT_DAYS:
        raise HTTPException(status_code=422, detail="Unknown day")
    updated = set_visit_day(body.visitDay)
    if updated is None:
        raise HTTPException(status_code=404, detail="No patient")
    return updated


@app.get("/api/medicines")
def read_medicines() -> list[dict]:
    return list_medicines()


@app.post("/api/medicines", status_code=201)
def create_medicine(body: MedicineIn) -> dict:
    name = " ".join(body.name.split())
    if not name:
        raise HTTPException(status_code=422, detail="Name is empty")
    created = add_medicine(name, body.when.strip(), body.dose.strip(), body.stockDays)
    if created is None:
        raise HTTPException(status_code=404, detail="No patient")
    return created


@app.post("/api/doses", status_code=201)
def create_dose(body: DoseIn) -> dict:
    if body.status not in ("taken", "missed"):
        raise HTTPException(status_code=422, detail="Unknown dose")
    created = add_dose(body.medicineId, body.status, body.reason.strip())
    if created is None:
        raise HTTPException(status_code=404, detail="No medicine")
    return created


@app.patch("/api/doses/{dose_id}")
def patch_dose(dose_id: int, body: ReasonIn) -> dict:
    updated = set_dose_reason(dose_id, body.reason.strip())
    if updated is None:
        raise HTTPException(status_code=404, detail="No dose")
    return updated


@app.get("/api/family")
def read_family() -> dict:
    view = family_view()
    if view is None:
        raise HTTPException(status_code=404, detail="No patient")
    return view


@app.get("/family")
def family_page() -> FileResponse:
    return FileResponse(os.path.join(STATIC, "family.html"))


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
    return await hear(audio, words)


@app.post("/api/speak")
async def speak_line(body: SpeakIn) -> dict:
    return await synthesize(body.text)


@app.get("/")
def index() -> FileResponse:
    return FileResponse(os.path.join(STATIC, "index.html"))


app.mount("/static", StaticFiles(directory=STATIC), name="static")
