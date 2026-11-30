# SMRITI

Voice-first companion for older patients. Setup asks for a name and consent. A spoken symptom or one medicine is saved only when she says Haan. Nothing is saved if consent is Nahi.

A saved medicine can be reminded from Home with "Dawai yaad dilao". Le li records a taken dose. Chhod di records a miss, asks why, then asks about dizziness. On the patient phone the wait is 15 seconds and the miss is 30 seconds, and the screen says the real app uses 15 and 30 minutes. The English family screen is at http://localhost:3000/family. A miss alerts that screen only when a family number was saved.

An emergency phrase stops the current task. She says "Abhi 108 par call kijiye." and shows Call 108. The same screen alerts family when a number was saved. The phrases include "seene mein dard", "saans nahi aa rahi", "behosh", and the Telugu and Tamil lines for chest pain and trouble breathing.

## Run

```bash
docker compose up --build
```

Open http://localhost:3000. No `.env` file and no API key are required. Postgres starts with the app. Without a speech key, the browser listens and speaks.

## Data

Compose creates a Postgres database named `smriti`. The app reaches it with `DATABASE_URL` inside the Docker network. A `.env` file is not required for that.

## Speech

Copy `.env.example` to `.env` and set `SARVAM_API_KEY`. The key stays on the server. Restart `docker compose up` after adding it. The phone screen does not name the speech service. Without the key, the page still opens and the browser handles speech.

Do not commit `.env`.
