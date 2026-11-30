# SMRITI

Voice-first companion for older patients. Stage 1 is setup only: choose a language, say your name, consent, and optionally leave a child's phone number. Nothing is saved if consent is Nahi.

## Run

```bash
docker compose up --build
```

Open http://localhost:3000. No `.env` file and no API key are required. Postgres starts with the app. Speech uses the browser recognizer until a Wispr key is set.

## Data

Compose creates a Postgres database named `smriti`. The app reaches it with `DATABASE_URL` inside the Docker network. A `.env` file is not required for that.

## Wispr Flow

Wispr Flow is the speech-to-text engine when a key is present. Copy `.env.example` to `.env` and set `WISPR_API_KEY`. The key stays on the server. Restart `docker compose up` after adding it. The screen shows "Wispr Flow" or "Browser" so you can see which engine heard the last line.

Do not commit `.env`.
