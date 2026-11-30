import re

VISIT_DAYS = (
    "kal",
    "aaj",
    "parson",
    "somvar",
    "mangalvar",
    "budhvar",
    "guruvar",
    "shukravar",
    "shanivar",
    "ravivar",
)

_DAY_WORDS = (
    ("somvar", ("somvar", "somvaar", "monday")),
    ("mangalvar", ("mangalvar", "mangal", "tuesday")),
    ("budhvar", ("budhvar", "budh", "wednesday")),
    ("guruvar", ("guruvar", "brihaspati", "thursday")),
    ("shukravar", ("shukravar", "friday")),
    ("shanivar", ("shanivar", "saturday")),
    ("ravivar", ("ravivar", "raviwar", "sunday")),
    ("parson", ("parson", "parso")),
    ("kal", ("kal",)),
    ("aaj", ("aaj", "today")),
)

_PARTS = (
    (r"stomach|tummy|\bpait\b|\bpet\b", "Pet dard"),
    (r"headache|\bhead\b|\bsar\b|\bsir\b", "Sir dard"),
    (r"\bback\b|\bkamar\b", "Kamar dard"),
    (r"\bthroat\b|\bgala\b", "Gala dard"),
    (r"\bknee\b|\bghutn\w*", "Ghutne mein dard"),
)
_NAMED = (
    (r"bukhar|\bfever\b", "Bukhar"),
    (r"khansi|\bcough\b", "Khansi"),
    (r"chakkar|dizziness|\bdizzy\b", "Chakkar"),
    (r"ulti|\bvomit\w*", "Ulti"),
    (r"loose motion|diarrhea|diarrhoea|\bdast\b", "Dast"),
    (r"kamzori|weakness", "Kamzori"),
    (r"\bdard\b|\bpain\b|\bache\b|\btakleef\b", "Dard"),
)
_NUMBERS = (
    ("ek", ("ek", "one", "1")),
    ("do", ("do", "dho", "doh", "doo", "two", "2")),
    ("teen", ("teen", "tin", "three", "3")),
    ("char", ("char", "chaar", "four", "4")),
    ("paanch", ("paanch", "panch", "five", "5")),
    ("chhe", ("chhe", "che", "six", "6")),
    ("saat", ("saat", "seven", "7")),
    ("aath", ("aath", "ath", "eight", "8")),
    ("nau", ("nau", "nine", "9")),
    ("das", ("das", "ten", "10")),
)
_UNITS = (
    ("din", ("din", "dino", "day", "days")),
    ("hafte", ("hafte", "hafta", "week", "weeks")),
    ("mahine", ("mahine", "mahina", "month", "months")),
)


_EMERGENCIES = (
    ("Chest pain", (
        r"s(?:ee|i)ne?\s+me(?:in|n)?\s+dard",
        r"\bchest pain\b",
        r"gunde noppi",
        r"nenju vali",
    )),
    ("Trouble breathing", (
        r"s(?:aa|a)ns\s+nahi[n]?\s+aa\s+rah",
        r"can'?t breathe",
        r"cannot breathe",
        r"oopiri\s+ra+va",
        r"moochu vara",
    )),
    ("Unconscious", (
        r"\bbehosh\b",
        r"\bunconscious\b",
    )),
)


def emergency_meaning(text: str) -> str:
    cleaned = _clean(text)
    for meaning, patterns in _EMERGENCIES:
        if any(re.search(pattern, cleaned) for pattern in patterns):
            return meaning
    return ""


def understand(text: str, pending: str | None = None, draft: dict | None = None) -> dict:
    cleaned = _clean(text)
    if not cleaned:
        return _mishear()
    if emergency_meaning(cleaned):
        return {
            "action": "emergency",
            "say": "Abhi 108 par call kijiye.",
            "meaning": emergency_meaning(cleaned),
            "draft": None,
        }
    if pending == "severity":
        return _take_severity(cleaned, draft or {})
    if pending == "duration":
        return _take_duration(cleaned, draft or {})
    if pending == "visit":
        return _take_visit(cleaned)
    if pending == "medname":
        return _take_medname(cleaned, draft or {})
    if pending == "medtime":
        return _take_medtime(cleaned, draft or {})
    if re.search(r"pooch|puch|sawal", cleaned):
        question = _question_text(cleaned)
        return {
            "action": "confirm",
            "say": f"Ye aap doctor se poochiye. {question}, sahi hai?",
            "draft": {"kind": "question", "summary": question},
        }
    medicine = _find_medicine(cleaned)
    if medicine:
        return _medicine_flow(medicine)
    if _is_question(cleaned):
        question = _question_text(cleaned)
        return {
            "action": "confirm",
            "say": f"Ye aap doctor se poochiye. {question}, sahi hai?",
            "draft": {"kind": "question", "summary": question},
        }
    label = _symptom(cleaned)
    if not label:
        return {
            "action": "offtopic",
            "say": "Main sirf takleef aur dawai likhti hoon.",
            "draft": None,
        }
    card = {
        "kind": "symptom",
        "label": label,
        "severity": _severity(cleaned),
        "duration": _duration(cleaned),
    }
    if not card["severity"]:
        ask = "Dard halka hai ya zyada?" if "dard" in label.lower() else "Yeh halka hai ya zyada?"
        return {"action": "followup", "pending": "severity", "say": ask, "draft": card}
    if not card["duration"]:
        return {
            "action": "followup",
            "pending": "duration",
            "say": "Yeh kab se hai?",
            "draft": card,
        }
    return _confirm(card)


def _take_severity(text: str, draft: dict) -> dict:
    severity = _severity(text)
    if not severity or draft.get("kind") != "symptom":
        return _mishear()
    draft = {**draft, "severity": severity}
    return _confirm(draft)


def _take_duration(text: str, draft: dict) -> dict:
    duration = _duration(text)
    if not duration or draft.get("kind") != "symptom":
        return _mishear()
    draft = {**draft, "duration": duration}
    return _confirm(draft)


def _take_visit(text: str) -> dict:
    day = _visit_day(text)
    if not day:
        return _mishear()
    when = "Kal" if day == "kal" else "Aaj" if day == "aaj" else f"{day.capitalize()} ko"
    if day == "parson":
        when = "Parson"
    return {
        "action": "confirm_visit",
        "say": f"{when} doctor ke paas. Sahi hai?",
        "visitDay": day,
        "draft": None,
    }


def _confirm(draft: dict) -> dict:
    parts = [draft.get("label") or "Takleef"]
    if draft.get("severity"):
        parts.append(draft["severity"])
    if draft.get("duration"):
        parts.append(f"{draft['duration']} se")
    summary = ", ".join(parts)
    ready = {**draft, "summary": summary}
    return {
        "action": "confirm",
        "say": f"{summary}. Sahi hai?",
        "draft": ready,
    }


def _mishear() -> dict:
    return {"action": "mishear", "say": "Mujhe sunai nahi diya. Dobara boliye.", "draft": None}


def _clean(text: str) -> str:
    value = text.strip().lower()
    value = value.replace("।", " ").replace("?", " ? ")
    return re.sub(r"\s+", " ", value).strip()


def _severity(text: str) -> str:
    hits: list[tuple[int, str]] = []
    for word, label in (("halka", "halka"), ("halki", "halka"), ("zyada", "zyada"), ("bahut", "zyada"), ("tez", "zyada")):
        match = re.search(rf"\b{word}\b", text)
        if match:
            hits.append((match.start(), label))
    if not hits:
        return ""
    hits.sort()
    return hits[-1][1]


def _duration(text: str) -> str:
    number_words = [word for _, words in _NUMBERS for word in words]
    unit_words = [word for _, words in _UNITS for word in words]
    match = re.search(
        rf"\b({'|'.join(number_words)})\s+({'|'.join(unit_words)})\b",
        text,
    )
    if match:
        number = next(label for label, words in _NUMBERS if match.group(1) in words)
        unit = next(label for label, words in _UNITS if match.group(2) in words)
        return f"{number} {unit}"
    if re.search(r"\bkal se\b|\bsince yesterday\b", text):
        return "kal"
    if re.search(r"\baaj se\b|\bsince today\b", text):
        return "aaj"
    return ""


def _symptom(text: str) -> str:
    for pattern, label in _PARTS:
        if re.search(pattern, text):
            return label
    for pattern, label in _NAMED:
        if re.search(pattern, text):
            return label
    return ""


def _is_question(text: str) -> bool:
    if re.search(r"pooch|puch|sawal", text):
        return True
    if "?" in text or re.search(r"\bkya\b", text):
        return _symptom(text) == ""
    return False


def _question_text(text: str) -> str:
    question = re.sub(r"\?", " ", text)
    question = re.sub(
        r"^(?:mujhe\s+)?(?:ye\s+)?(?:doctor se\s+)?(?:poochna|poochhna|puchna|sawal)\s+(?:hai|tha)?\s*",
        "",
        question,
    ).strip(" ,.")
    if not question:
        question = text.replace("?", "").strip()
    return question[:120]


_MEDICINE_NAMES = (
    "metformin",
    "glimepiride",
    "telmisartan",
    "amlodipine",
    "atenolol",
    "losartan",
    "paracetamol",
    "crocin",
    "dolo",
    "azithromycin",
    "pantoprazole",
    "thyroxine",
    "eltroxin",
    "ecosprin",
    "aspirin",
    "atorvastatin",
    "insulin",
    "amoxicillin",
    "cetirizine",
    "omeprazole",
    "rosuvastatin",
    "clopidogrel",
)
_TIME_SLOTS = (
    ("subah", ("subah", "morning", "savere")),
    ("dopahar", ("dopahar", "afternoon")),
    ("shaam", ("shaam", "sham", "evening")),
    ("raat", ("raat", "night")),
)
_MED_SKIP = {
    "mujhe", "meri", "mera", "subah", "savere", "dopahar", "afternoon", "shaam",
    "sham", "evening", "raat", "night", "morning", "goli", "goliyan", "tablet",
    "tablets", "dawai", "davai", "medicine", "leni", "lena", "khani", "kha",
    "liya", "this", "that", "with", "from", "have", "hai", "hoon", "roz",
    "daily", "bachi", "bacha", "bache", "left", "khatam", "remaining", "din",
    "dino", "days", "ki", "ke", "ka", "ko", "se", "mein", "men", "one", "two",
    "three", "four", "ek", "do", "dho", "doh", "teen", "char", "sahi", "please",
    "boliye", "batao", "time", "naam",
}
_STOCK_WORDS = {"ek": 1, "do": 2, "teen": 3, "char": 4, "paanch": 5, "chhe": 6, "saat": 7, "aath": 8, "nau": 9, "das": 10}
_STOCK_SAY = {1: "Ek", 2: "Do", 3: "Teen", 4: "Char", 5: "Paanch"}


def _titled(word: str) -> str:
    return word[:1].upper() + word[1:]


def _when_slots(text: str) -> list[str]:
    found = []
    for label, words in _TIME_SLOTS:
        if any(re.search(rf"\b{word}\b", text) for word in words):
            found.append(label)
    return found


def _dose_text(text: str) -> str:
    number_words = [word for _, words in _NUMBERS for word in words]
    match = re.search(
        rf"\b({'|'.join(number_words)})\s+(goli|goliyan|tablet|tablets)\b",
        text,
    )
    if not match:
        return ""
    number = next(label for label, words in _NUMBERS if match.group(1) in words)
    unit = "tablet" if match.group(2).startswith("tablet") else "goli"
    return f"{number} {unit}"


def _stock_days(text: str) -> int | None:
    if not re.search(r"bachi|bacha|bache|left|khatam|remaining", text):
        return None
    number_words = [word for _, words in _NUMBERS for word in words]
    match = re.search(rf"\b({'|'.join(number_words)})\s+din\b", text)
    if not match:
        return None
    label = next(name for name, words in _NUMBERS if match.group(1) in words)
    return _STOCK_WORDS.get(label)


def _find_medicine(text: str) -> dict | None:
    name = ""
    for known in _MEDICINE_NAMES:
        if re.search(rf"\b{known}\b", text):
            name = _titled(known)
            break
    cue = re.search(r"\b(goli|goliyan|tablet|tablets|dawai|davai|medicine|leni|lena|khani)\b", text)
    if not name and cue:
        for word in re.findall(r"[a-z]{4,}", text):
            if word not in _MED_SKIP and not _symptom(word):
                name = _titled(word)
                break
    if not name and not cue:
        return None
    slots = _when_slots(text)
    return {
        "kind": "medicine",
        "name": name,
        "when": " aur ".join(slots),
        "dose": _dose_text(text),
        "stockDays": _stock_days(text),
    }


def _medicine_flow(draft: dict) -> dict:
    if not draft.get("name"):
        return {
            "action": "followup",
            "pending": "medname",
            "say": "Dawai ka naam boliye.",
            "draft": draft,
        }
    if not draft.get("when"):
        return {
            "action": "followup",
            "pending": "medtime",
            "say": "Subah, dopahar, shaam ya raat?",
            "draft": draft,
        }
    return _confirm_medicine(draft)


def _confirm_medicine(draft: dict) -> dict:
    parts = [draft["name"]]
    if draft.get("when"):
        parts.append(draft["when"])
    if draft.get("dose"):
        parts.append(draft["dose"])
    summary = ", ".join(parts)
    say = f"{summary}. Sahi hai?"
    stock = draft.get("stockDays")
    if isinstance(stock, int) and stock in _STOCK_SAY:
        say = f"{summary}. {_STOCK_SAY[stock]} din bachi hai, sahi hai?"
    ready = {**draft, "summary": summary}
    return {"action": "confirm", "say": say, "draft": ready}


def _take_medname(text: str, draft: dict) -> dict:
    found = _find_medicine(text) or {}
    name = found.get("name") or ""
    if not name:
        return _mishear()
    merged = {
        **draft,
        "kind": "medicine",
        "name": name,
        "when": draft.get("when") or found.get("when") or "",
        "dose": draft.get("dose") or found.get("dose") or "",
        "stockDays": draft.get("stockDays") if draft.get("stockDays") is not None else found.get("stockDays"),
    }
    return _medicine_flow(merged)


def _take_medtime(text: str, draft: dict) -> dict:
    slots = _when_slots(text)
    if not slots or draft.get("kind") != "medicine" or not draft.get("name"):
        return _mishear()
    merged = {**draft, "when": " aur ".join(slots)}
    if not merged.get("dose"):
        merged["dose"] = _dose_text(text)
    return _confirm_medicine(merged)


def _visit_day(text: str) -> str:
    for canonical, words in _DAY_WORDS:
        for word in words:
            if re.search(rf"\b{word}\b", text):
                return canonical
    return ""
