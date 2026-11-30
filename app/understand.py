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


def understand(text: str, pending: str | None = None, draft: dict | None = None) -> dict:
    cleaned = _clean(text)
    if not cleaned:
        return _mishear()
    if pending == "severity":
        return _take_severity(cleaned, draft or {})
    if pending == "duration":
        return _take_duration(cleaned, draft or {})
    if pending == "visit":
        return _take_visit(cleaned)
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


def _visit_day(text: str) -> str:
    for canonical, words in _DAY_WORDS:
        for word in words:
            if re.search(rf"\b{word}\b", text):
                return canonical
    return ""
