# SMRITI

Voice-first companion for older patients. Setup asks for a name and consent. After that, a spoken symptom is saved only when she says Haan. Nothing is saved if consent is Nahi.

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
