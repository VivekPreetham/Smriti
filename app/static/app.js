const LANGUAGES = [
  { id: "hinglish", label: "Hinglish" },
  { id: "hi", label: "हिन्दी" },
  { id: "te", label: "తెలుగు" },
  { id: "ta", label: "தமிழ்" },
  { id: "kn", label: "ಕನ್ನಡ" },
  { id: "bn", label: "বাংলা" },
  { id: "mr", label: "मराठी" },
  { id: "en", label: "English" },
];

const NUMBER_WORDS = {
  zero: "0", oh: "0", shunya: "0", sunya: "0",
  one: "1", ek: "1",
  two: "2", do: "2",
  three: "3", teen: "3", tin: "3",
  four: "4", char: "4", chaar: "4",
  five: "5", paanch: "5", panch: "5",
  six: "6", chhe: "6", che: "6", chhah: "6",
  seven: "7", saat: "7", sat: "7",
  eight: "8", aath: "8", aat: "8",
  nine: "9", nau: "9",
};

const state = {
  screen: "language",
  returnScreen: null,
  language: "hinglish",
  speechReady: false,
  preferBrowser: true,
  patient: null,
  name: "",
  phone: "",
  heard: "",
  failures: 0,
  listening: false,
  busy: false,
  stop: null,
  currentAudio: null,
  cards: [],
  draft: null,
  pending: "",
  prompt: "",
  visitDay: "",
  evening: false,
  medicines: [],
  reminder: null,
  doseId: null,
};

let listenSession = 0;
const view = document.getElementById("view");
const langBtn = document.getElementById("langBtn");

function languageLabel(id) {
  const found = LANGUAGES.find((item) => item.id === id);
  return found ? found.label : "Hinglish";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

let speakToken = 0;
let discardListen = false;
let reminderTimers = [];
let snoozeTimer = null;

function clearReminderTimers() {
  reminderTimers.forEach((timer) => clearTimeout(timer));
  reminderTimers = [];
  if (snoozeTimer) {
    clearTimeout(snoozeTimer);
    snoozeTimer = null;
  }
}

function stopListenQuiet() {
  if (state.currentAudio) {
    state.currentAudio.pause();
    state.currentAudio = null;
  }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  if (!state.listening && !state.stop) return;
  discardListen = true;
  if (state.stop) state.stop();
  state.listening = false;
  state.stop = null;
}

function speakLocal(text, token, then) {
  if (!window.speechSynthesis) {
    if (token === speakToken && then) then();
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "hi-IN";
  utterance.rate = 0.92;
  const voice = window.speechSynthesis.getVoices().find((item) =>
    item.lang && item.lang.toLowerCase().startsWith("hi")
  );
  if (voice) utterance.voice = voice;
  utterance.onend = () => {
    if (token === speakToken && then) then();
  };
  window.speechSynthesis.speak(utterance);
}

function playSpeech(audioBase64, token, then) {
  const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
  state.currentAudio = audio;
  audio.onended = () => {
    if (state.currentAudio === audio) state.currentAudio = null;
    if (token === speakToken && then) then();
  };
  audio.onerror = () => speakLocal(state.lastSpoken || "", token, then);
  audio.play().catch(() => speakLocal(state.lastSpoken || "", token, then));
}

async function speak(text, then) {
  stopListenQuiet();
  const token = ++speakToken;
  state.lastSpoken = text;
  if (state.speechReady) {
    try {
      const response = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const result = await response.json();
      if (token !== speakToken) return;
      if (result.audioBase64) {
        playSpeech(result.audioBase64, token, then);
        return;
      }
    } catch (_error) { /* use the browser voice */ }
  }
  if (token !== speakToken) return;
  speakLocal(text, token, then);
}

function cleanName(text) {
  let value = text.trim().replace(/[.।]+$/g, "");
  value = value.replace(/^(mera naam|meraa naam|my name is|i am|main|naam)\s+/i, "");
  value = value.replace(/\s+(hai|hoon|hun|hu)$/i, "");
  return value.trim();
}

function phoneDigits(text) {
  const digits = text.replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  let spoken = "";
  words.forEach((word) => {
    if (NUMBER_WORDS[word]) spoken += NUMBER_WORDS[word];
  });
  return spoken.length >= 10 ? spoken.slice(-10) : spoken;
}

function yesNo(text) {
  const value = text.toLowerCase();
  if (/\b(nahi|nahin|no)\b/.test(value)) return "nahi";
  if (/\b(haan|han|yes|ji)\b/.test(value)) return "haan";
  return null;
}

function updateLangBtn() {
  langBtn.textContent = languageLabel(state.language);
}

function micButton(label) {
  const mode = state.listening ? "listening" : "";
  const text = state.listening ? "Ruko" : label;
  return `<div class="mic-wrap">
    <button type="button" id="mic" class="mic ${mode}" ${state.busy ? "disabled" : ""}>${text}</button>
  </div>`;
}

function fallbackFields(placeholder) {
  if (state.failures < 2) return "";
  return `<input id="typed" class="big-input" placeholder="${placeholder}" autocomplete="off">
    <button type="button" id="typedOk" class="primary">Theek hai</button>
    <button type="button" id="dobara" class="text-btn">Dobara</button>`;
}

function render() {
  updateLangBtn();
  const say = {
    language: "Aap kaun si bhasha bolenge?",
    askName: "Namaste! Aapka naam kya hai?",
    confirmName: `Aapka naam ${state.name} hai. Sahi hai?`,
    consent: "Main aapki baatein doctor ke liye likhun? Haan ya Nahi.",
    askPhone: "Bachche ka phone number bataiye.",
    confirmPhone: `Number ${state.phone.split("").join(" ")} hai. Sahi hai?`,
    closed: "Theek hai. Kuch save nahi kiya.",
    home: state.evening ? "Kuch aur yaad rakhna hai?" : "SMRITI ko batao",
    followup: state.prompt,
    confirmCard: state.prompt,
    askVisit: "Doctor kab milenge?",
    confirmVisit: state.prompt,
    reminder: state.reminder ? `${state.reminder.medicine.name} lene ka time hai.` : "Dawai ka time hai.",
    ringing: "Phone baj raha hai.",
    askWhy: "Kyun chhoda?",
    askDizzy: "Chakkar aa raha hai? Haan ya Nahi.",
    emergency: "Abhi 108 par call kijiye.",
  }[state.screen];

  let body = "";
  if (state.screen === "language") {
    const cards = LANGUAGES.map((item) => {
      const selected = item.id === state.language ? "selected" : "";
      return `<button type="button" class="choice ${selected}" data-lang="${item.id}">${item.label}</button>`;
    }).join("");
    body = `<div class="grid">${cards}</div><button type="button" id="next" class="primary">Aage badho</button>`;
  } else if (state.screen === "askName") {
    body = `${fallbackFields("Naam likhiye")}${micButton("Naam boliye")}`;
  } else if (state.screen === "confirmName" || state.screen === "consent" || state.screen === "confirmPhone") {
    const extra = state.failures >= 2 ? `<button type="button" id="dobara" class="text-btn">Dobara</button>` : "";
    body = `<div class="card"><p class="fact">${escapeHtml(state.screen === "confirmPhone" ? state.phone : state.screen === "confirmName" ? state.name : "Haan ya Nahi")}</p>
      <div class="row"><button type="button" id="haan" class="yes">Haan</button><button type="button" id="nahi" class="no">Nahi</button></div>${extra}</div>
      ${micButton("Haan ya Nahi")}`;
  } else if (state.screen === "askPhone") {
    body = `<button type="button" id="skip" class="text-btn">Baad mein</button>${fallbackFields("Number likhiye")}${micButton("Number boliye")}`;
  } else if (state.screen === "closed") {
    body = `<button type="button" id="again" class="primary">Shuru karo</button>`;
  } else if (state.screen === "home") {
    const symptoms = state.cards.filter((card) => card.kind === "symptom");
    const questions = state.cards.filter((card) => card.kind === "question");
    const remind = state.medicines.length
      ? `<button type="button" id="remind" class="chip">Dawai yaad dilao</button>`
      : "";
    body = `${listBlock("Meri list", symptoms)}${listBlock("Doctor se poochna hai", questions)}${medicineBlock()}
      <div class="tools">
        <button type="button" id="playList" class="chip">List suno</button>
        <button type="button" id="evening" class="chip">Shaam ka sawal</button>
        ${remind}
      </div>
      ${fallbackFields("Takleef likhiye")}
      ${micButton("Boliye")}
      <a class="text-btn" href="/family">Parivar ki screen</a>
      <button type="button" id="reset" class="text-btn">Dobara shuru</button>`;
  } else if (state.screen === "followup") {
    const choices = state.pending === "severity"
      ? `<div class="row"><button type="button" id="halka" class="yes">Halka</button><button type="button" id="zyada" class="no">Zyada</button></div>${state.failures >= 2 ? '<button type="button" id="dobara" class="text-btn">Dobara</button>' : ""}`
      : state.pending === "medtime"
        ? `<div class="tools">${["subah", "dopahar", "shaam", "raat"].map((slot) => `<button type="button" class="chip" data-slot="${slot}">${slot}</button>`).join("")}</div>`
        : fallbackFields(state.pending === "medname" ? "Naam likhiye" : "Kitne din se");
    body = `${choices}${micButton("Boliye")}`;
  } else if (state.screen === "confirmCard" || state.screen === "confirmVisit") {
    const fact = state.screen === "confirmVisit" ? state.visitDay : ((state.draft && state.draft.summary) || "");
    const extra = state.failures >= 2 ? `<button type="button" id="dobara" class="text-btn">Dobara</button>` : "";
    body = `<div class="card"><p class="fact">${escapeHtml(fact)}</p>
      <div class="row"><button type="button" id="haan" class="yes">Haan</button><button type="button" id="nahi" class="no">Nahi</button></div>${extra}</div>
      ${micButton("Haan ya Nahi")}`;
  } else if (state.screen === "askVisit") {
    body = `<button type="button" id="kal" class="chip">Kal</button>${fallbackFields("Din likhiye")}${micButton("Din boliye")}`;
  } else if (state.screen === "reminder" || state.screen === "ringing") {
    const snooze = state.reminder && state.reminder.snoozes < 2
      ? `<button type="button" id="abhina" class="chip">Abhi nahi</button>`
      : "";
    body = `<p class="note">Demo: 15 second, phir 30 second. Asli app: 15 minute, phir 30 minute.</p>
      <div class="row"><button type="button" id="leli" class="yes">Le li</button><button type="button" id="chhod" class="no">Chhod di</button></div>
      ${snooze}${micButton("Boliye")}`;
  } else if (state.screen === "askWhy") {
    body = `${fallbackFields("Kaaran likhiye")}${micButton("Boliye")}`;
  } else if (state.screen === "askDizzy") {
    body = `<div class="row"><button type="button" id="haan" class="yes">Haan</button><button type="button" id="nahi" class="no">Nahi</button></div>${micButton("Haan ya Nahi")}`;
  } else if (state.screen === "emergency") {
    body = `<a class="call" href="tel:108">Call 108</a><button type="button" id="ghar" class="text-btn">Ghar</button>`;
  }

  view.innerHTML = `<p class="say">${escapeHtml(say)}</p>${body}`;
  bindView();
}

function bindView() {
  view.querySelectorAll("[data-lang]").forEach((button) => {
    button.addEventListener("click", () => {
      state.language = button.dataset.lang;
      render();
    });
  });
  const next = document.getElementById("next");
  if (next) next.addEventListener("click", confirmLanguage);
  const mic = document.getElementById("mic");
  if (mic) mic.addEventListener("click", toggleMic);
  const haan = document.getElementById("haan");
  if (haan) haan.addEventListener("click", () => pressAnswer("haan"));
  const nahi = document.getElementById("nahi");
  if (nahi) nahi.addEventListener("click", () => pressAnswer("nahi"));
  const skip = document.getElementById("skip");
  if (skip) skip.addEventListener("click", () => savePatient(null));
  const again = document.getElementById("again");
  if (again) again.addEventListener("click", startOverLocal);
  const reset = document.getElementById("reset");
  if (reset) reset.addEventListener("click", resetPatient);
  const dobara = document.getElementById("dobara");
  if (dobara) dobara.addEventListener("click", () => { if (!state.listening) toggleMic(); });
  const typedOk = document.getElementById("typedOk");
  if (typedOk) typedOk.addEventListener("click", submitTyped);
  const playList = document.getElementById("playList");
  if (playList) playList.addEventListener("click", speakList);
  const evening = document.getElementById("evening");
  if (evening) evening.addEventListener("click", startEvening);
  const halka = document.getElementById("halka");
  if (halka) halka.addEventListener("click", () => takeSpeech("halka"));
  const zyada = document.getElementById("zyada");
  if (zyada) zyada.addEventListener("click", () => takeSpeech("zyada"));
  const kal = document.getElementById("kal");
  if (kal) kal.addEventListener("click", () => takeSpeech("kal"));
  view.querySelectorAll("[data-slot]").forEach((button) => {
    button.addEventListener("click", () => takeSpeech(button.dataset.slot));
  });
  const remind = document.getElementById("remind");
  if (remind) remind.addEventListener("click", () => openReminder(false));
  const leli = document.getElementById("leli");
  if (leli) leli.addEventListener("click", () => chooseTaken());
  const chhod = document.getElementById("chhod");
  if (chhod) chhod.addEventListener("click", () => chooseMiss());
  const abhina = document.getElementById("abhina");
  if (abhina) abhina.addEventListener("click", () => chooseSnooze());
  const ghar = document.getElementById("ghar");
  if (ghar) ghar.addEventListener("click", () => {
    state.screen = "home";
    state.pending = "";
    state.draft = null;
    render();
  });
}

function medicineBlock() {
  if (!state.medicines.length) return "";
  const rows = state.medicines.map((item) => {
    const bits = [item.name, item.when, item.dose].filter(Boolean).join(", ");
    return `<li>${escapeHtml(bits)}</li>`;
  }).join("");
  return `<section class="list-block"><h2>Dawai</h2><ul>${rows}</ul></section>`;
}

function listBlock(title, items) {
  if (!items.length) {
    return `<section class="list-block"><h2>${title}</h2><p class="hint">Abhi khaali hai.</p></section>`;
  }
  const rows = items.map((item) => `<li>${escapeHtml(item.summary)}</li>`).join("");
  return `<section class="list-block"><h2>${title}</h2><ul>${rows}</ul></section>`;
}

function speakList() {
  const symptoms = state.cards.filter((card) => card.kind === "symptom");
  const questions = state.cards.filter((card) => card.kind === "question");
  if (!symptoms.length && !questions.length) {
    speak("Meri list khaali hai.");
    return;
  }
  if (symptoms.length) {
    const line = symptoms.slice(0, 3).map((card) => card.summary).join(". ");
    speak(`Meri list. ${line}.`, () => {
      if (questions.length) {
        speak(`Doctor se poochna hai. ${questions[0].summary}.`);
      }
    });
    return;
  }
  speak(`Doctor se poochna hai. ${questions[0].summary}.`);
}

function startEvening() {
  state.evening = true;
  state.failures = 0;
  render();
  speak("Kuch aur yaad rakhna hai?");
}

async function confirmLanguage() {
  if (state.patient) {
    await fetch("/api/patient", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: state.language }),
    });
    const saved = await fetch("/api/patient").then((res) => res.json());
    if (saved) state.patient = saved;
  }
  const back = state.returnScreen;
  state.returnScreen = null;
  state.failures = 0;
  if (back) {
    state.screen = back;
    render();
    return;
  }
  state.screen = "askName";
  render();
  speak("Namaste! Aapka naam kya hai?");
}

function openLanguage() {
  if (state.listening && state.stop) state.stop();
  if (state.screen !== "language") state.returnScreen = state.screen;
  state.screen = "language";
  render();
}

function startOverLocal() {
  state.name = "";
  state.phone = "";
  state.heard = "";
  state.failures = 0;
  state.returnScreen = null;
  state.cards = [];
  state.draft = null;
  state.pending = "";
  state.prompt = "";
  state.visitDay = "";
  state.evening = false;
  state.medicines = [];
  state.reminder = null;
  state.doseId = null;
  clearReminderTimers();
  state.screen = "language";
  render();
}

async function resetPatient() {
  await fetch("/api/patient", { method: "DELETE" });
  state.patient = null;
  startOverLocal();
}

function onMishear() {
  state.listening = false;
  state.busy = false;
  state.failures += 1;
  render();
  speak("Mujhe sunai nahi diya. Dobara boliye.");
}

async function checkEmergency(text) {
  try {
    const response = await fetch("/api/emergency", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!response.ok) return null;
    const hit = await response.json();
    return hit.matched ? hit : null;
  } catch (_error) {
    return null;
  }
}

function openEmergency(hit) {
  clearReminderTimers();
  stopListenQuiet();
  state.pending = "";
  state.draft = null;
  state.failures = 0;
  state.busy = false;
  state.listening = false;
  state.screen = "emergency";
  render();
  speak(hit && hit.alerted
    ? "Abhi 108 par call kijiye. Parivar ko bata diya."
    : "Abhi 108 par call kijiye.");
}

async function onHeard(text) {
  state.heard = text;
  state.listening = false;
  state.busy = false;
  const hit = await checkEmergency(text);
  if (hit) {
    openEmergency(hit);
    return;
  }
  if (state.screen === "reminder" || state.screen === "ringing") {
    answerDose(text);
    return;
  }
  if (state.screen === "askWhy") {
    saveReason(text);
    return;
  }
  if (state.screen === "askDizzy") {
    const dizzy = yesNo(text);
    if (!dizzy) return onMishear();
    finishDizzy(dizzy);
    return;
  }
  if (state.screen === "home" || state.screen === "followup" || state.screen === "askVisit") {
    takeSpeech(text);
    return;
  }
  if (state.screen === "confirmCard" || state.screen === "confirmVisit") {
    const cardAnswer = yesNo(text);
    if (!cardAnswer) return onMishear();
    pressAnswer(cardAnswer);
    return;
  }
  if (state.screen === "askName") {
    const name = cleanName(text);
    if (!name) return onMishear();
    state.name = name;
    state.failures = 0;
    state.screen = "confirmName";
    render();
    speak(`Aapka naam ${name} hai. Sahi hai?`);
    return;
  }
  if (state.screen === "askPhone") {
    const digits = phoneDigits(text);
    if (digits.length < 10) return onMishear();
    state.phone = digits;
    state.failures = 0;
    state.screen = "confirmPhone";
    render();
    speak(`Number ${digits.split("").join(" ")} hai. Sahi hai?`);
    return;
  }
  const answer = yesNo(text);
  if (!answer) return onMishear();
  pressAnswer(answer);
}

function pressAnswer(answer) {
  if (state.screen === "confirmName") {
    if (answer === "nahi") {
      state.name = "";
      state.failures = 0;
      state.screen = "askName";
      render();
      speak("Namaste! Aapka naam kya hai?");
      return;
    }
    state.failures = 0;
    state.screen = "consent";
    render();
    speak("Main aapki baatein doctor ke liye likhun? Haan ya Nahi.");
    return;
  }
  if (state.screen === "consent") {
    if (answer === "nahi") {
      state.name = "";
      state.phone = "";
      state.failures = 0;
      state.screen = "closed";
      render();
      speak("Theek hai. Kuch save nahi kiya.");
      return;
    }
    state.failures = 0;
    state.screen = "askPhone";
    render();
    speak("Bachche ka phone number bataiye.");
    return;
  }
  if (state.screen === "confirmPhone") {
    if (answer === "nahi") {
      state.phone = "";
      state.failures = 0;
      state.screen = "askPhone";
      render();
      speak("Bachche ka phone number bataiye.");
      return;
    }
    savePatient(state.phone);
    return;
  }
  if (state.screen === "confirmCard") {
    if (answer === "nahi") {
      state.draft = null;
      state.pending = "";
      state.failures = 0;
      state.screen = "home";
      render();
      speak("Dobara boliye.");
      return;
    }
    if (state.draft && state.draft.kind === "medicine") saveMedicine();
    else saveCard();
    return;
  }
  if (state.screen === "askDizzy") {
    finishDizzy(answer);
    return;
  }
  if (state.screen === "confirmVisit") {
    if (answer === "nahi") {
      state.pending = "visit";
      state.failures = 0;
      state.screen = "askVisit";
      render();
      speak("Dobara boliye.");
      return;
    }
    saveVisit();
  }
}

async function takeSpeech(text) {
  const value = text.trim();
  if (!value) return onMishear();
  if (state.screen === "home" && state.evening) {
    const answer = yesNo(value);
    if (answer === "nahi") {
      state.evening = false;
      state.failures = 0;
      render();
      speak("Theek hai.");
      return;
    }
    if (answer === "haan") {
      state.evening = false;
      state.failures = 0;
      render();
      speak("SMRITI ko batao.");
      return;
    }
  }
  state.busy = true;
  render();
  const response = await fetch("/api/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: value,
      pending: state.pending || null,
      draft: state.draft,
    }),
  });
  const result = await response.json();
  state.busy = false;
  if (!response.ok || result.action === "mishear") {
    onMishear();
    return;
  }
  if (result.action === "emergency") {
    openEmergency(await checkEmergency(value));
    return;
  }
  state.failures = 0;
  state.heard = value;
  if (result.draft) state.draft = result.draft;
  if (result.action === "offtopic") {
    state.draft = null;
    state.pending = "";
    state.evening = false;
    state.screen = "home";
    render();
    speak(result.say);
    return;
  }
  if (result.action === "followup") {
    state.pending = result.pending;
    state.prompt = result.say;
    state.screen = "followup";
    render();
    speak(result.say);
    return;
  }
  if (result.action === "confirm_visit") {
    state.visitDay = result.visitDay;
    state.prompt = result.say;
    state.pending = "";
    state.screen = "confirmVisit";
    render();
    speak(result.say);
    return;
  }
  state.prompt = result.say;
  state.pending = "";
  state.screen = "confirmCard";
  render();
  speak(result.say);
}

async function saveCard() {
  if (!state.draft) return;
  state.busy = true;
  render();
  const response = await fetch("/api/cards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: state.draft.kind, summary: state.draft.summary }),
  });
  state.busy = false;
  if (!response.ok) {
    render();
    return;
  }
  const card = await response.json();
  state.cards.push(card);
  const askVisit = state.cards.length === 1 && !state.visitDay;
  const kind = card.kind;
  state.draft = null;
  state.pending = "";
  state.failures = 0;
  state.evening = false;
  if (askVisit) {
    state.screen = "askVisit";
    state.pending = "visit";
    state.visitDay = "";
    render();
    speak("Likh liya. Doctor kab milenge?");
    return;
  }
  state.screen = "home";
  render();
  speak(kind === "question"
    ? "Likh liya."
    : "Likh liya. Doctor ke paas jaane se pehle yaad dilaungi.");
}

async function saveVisit() {
  state.busy = true;
  render();
  const response = await fetch("/api/patient/visit", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visitDay: state.visitDay }),
  });
  state.busy = false;
  if (!response.ok) {
    render();
    return;
  }
  state.patient = await response.json();
  state.visitDay = state.patient.visitDay || "";
  state.pending = "";
  state.failures = 0;
  state.screen = "home";
  render();
  speak("Theek hai. Yaad rakha.");
}

async function saveMedicine() {
  if (!state.draft || state.draft.kind !== "medicine") return;
  state.busy = true;
  render();
  const response = await fetch("/api/medicines", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: state.draft.name,
      when: state.draft.when || "",
      dose: state.draft.dose || "",
      stockDays: state.draft.stockDays,
    }),
  });
  state.busy = false;
  if (!response.ok) {
    render();
    return;
  }
  const medicine = await response.json();
  state.medicines.push(medicine);
  const stock = medicine.stockDays;
  state.draft = null;
  state.pending = "";
  state.failures = 0;
  state.screen = "home";
  render();
  if (stock !== null && stock !== undefined && stock <= 3) {
    speak("Likh liya. Pharmacy se le aana.");
    return;
  }
  speak("Likh liya. Dawai ka time aane par yaad dilaungi.");
}

function openReminder(keepSnooze) {
  const medicine = state.medicines[state.medicines.length - 1];
  if (!medicine) return;
  clearReminderTimers();
  const snoozes = keepSnooze && state.reminder ? state.reminder.snoozes : 0;
  state.reminder = { medicine, snoozes };
  state.failures = 0;
  state.screen = "reminder";
  render();
  speak(`${medicine.name} lene ka time hai.`);
  armReminderTimers();
}

function armReminderTimers() {
  clearReminderTimers();
  reminderTimers.push(setTimeout(() => {
    if (state.screen !== "reminder") return;
    state.screen = "ringing";
    render();
    speak(`${state.reminder.medicine.name} lene ka time hai.`);
  }, 15000));
  reminderTimers.push(setTimeout(() => {
    if (state.screen !== "reminder" && state.screen !== "ringing") return;
    recordDose("missed", "No reply").then(() => {
      state.screen = "home";
      state.reminder = null;
      render();
      speak(familyLine("Dawai chhoot gayi."));
    });
  }, 30000));
}

function familyLine(first) {
  if (state.patient && state.patient.familyPhone) return `${first} Parivar ko bata diya.`;
  return first;
}

async function recordDose(status, reason) {
  if (!state.reminder) return null;
  const response = await fetch("/api/doses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      medicineId: state.reminder.medicine.id,
      status,
      reason: reason || "",
    }),
  });
  if (!response.ok) return null;
  const dose = await response.json();
  state.doseId = dose.id;
  return dose;
}

async function chooseTaken() {
  clearReminderTimers();
  await recordDose("taken", "");
  state.reminder = null;
  state.failures = 0;
  state.screen = "home";
  render();
  speak("Theek hai. Likh liya.");
}

async function chooseMiss() {
  clearReminderTimers();
  await recordDose("missed", "");
  state.failures = 0;
  state.screen = "askWhy";
  render();
  speak("Kyun chhoda?");
}

function chooseSnooze() {
  if (!state.reminder || state.reminder.snoozes >= 2) return;
  clearReminderTimers();
  state.reminder.snoozes += 1;
  state.failures = 0;
  state.screen = "home";
  render();
  speak("Theek hai. 15 minute baad yaad dilaungi.");
  snoozeTimer = setTimeout(() => openReminder(true), 15000);
}

function answerDose(text) {
  const value = text.toLowerCase();
  if (/\bchhod\b|nahi li|miss/.test(value)) {
    chooseMiss();
    return;
  }
  if (/abhi nahi|baad mein|later/.test(value)) {
    chooseSnooze();
    return;
  }
  if (/le liya|le li|kha liya|kha li|taken|\bhaan\b|\bhan\b|\byes\b/.test(value)) {
    chooseTaken();
    return;
  }
  onMishear();
}

async function saveReason(text) {
  const reason = text.trim().slice(0, 200);
  if (!reason || !state.doseId) return onMishear();
  await fetch(`/api/doses/${state.doseId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  state.failures = 0;
  state.screen = "askDizzy";
  render();
  speak("Chakkar aa raha hai? Haan ya Nahi.");
}

async function finishDizzy(answer) {
  state.failures = 0;
  if (answer === "haan") {
    await fetch("/api/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "symptom", summary: "Chakkar" }),
    }).then(async (response) => {
      if (response.ok) state.cards.push(await response.json());
    });
  }
  state.reminder = null;
  state.doseId = null;
  state.screen = "home";
  render();
  speak(answer === "haan" ? familyLine("Likh liya.") : familyLine("Theek hai."));
}

function submitTyped() {
  const input = document.getElementById("typed");
  if (!input) return;
  onHeard(input.value);
}

async function savePatient(phone) {
  state.busy = true;
  render();
  const response = await fetch("/api/patient", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: state.name,
      language: state.language,
      familyPhone: phone,
    }),
  });
  state.busy = false;
  if (!response.ok) {
    render();
    return;
  }
  state.patient = await response.json();
  state.phone = phone || "";
  state.heard = "";
  state.failures = 0;
  state.screen = "home";
  render();
  speak("Theek hai. Mic dabao aur baat batao.");
}

function toggleMic() {
  if (state.busy) return;
  if (state.listening) {
    if (state.stop) state.stop();
    return;
  }
  state.listening = true;
  render();
  const session = ++listenSession;
  const useBrowser = state.preferBrowser || !state.speechReady;
  if (useBrowser) listenBrowser(session);
  else listenRecorded(session);
}

function listenBrowser(session) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    state.listening = false;
    onMishear();
    return;
  }
  const rec = new Recognition();
  rec.lang = "hi-IN";
  rec.interimResults = true;
  let text = "";
  let settled = false;
  const timer = setTimeout(() => settle(text.trim()), 6000);
  function settle(value) {
    if (settled || session !== listenSession) return;
    settled = true;
    clearTimeout(timer);
    try { rec.stop(); } catch (_error) { /* already stopped */ }
    state.stop = null;
    if (discardListen) {
      discardListen = false;
      state.listening = false;
      return;
    }
    if (!value) onMishear();
    else onHeard(value);
  }
  rec.onresult = (event) => {
    text = "";
    for (let i = 0; i < event.results.length; i += 1) {
      text += event.results[i][0].transcript;
    }
    if (event.results[event.results.length - 1].isFinal) settle(text.trim());
  };
  rec.onerror = (event) => {
    if (event.error === "aborted") return;
    settle("");
  };
  rec.onend = () => {
    if (!settled) settle(text.trim());
  };
  state.stop = () => settle(text.trim());
  try {
    rec.start();
  } catch (_error) {
    settle("");
  }
}

function rmsOf(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

function downsample(chunks, inRate, outRate) {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const merged = new Float32Array(length);
  let offset = 0;
  chunks.forEach((chunk) => {
    merged.set(chunk, offset);
    offset += chunk.length;
  });
  if (inRate === outRate) return merged;
  const ratio = inRate / outRate;
  const outLength = Math.round(merged.length / ratio);
  const result = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const position = i * ratio;
    const left = Math.floor(position);
    const right = Math.min(left + 1, merged.length - 1);
    const weight = position - left;
    result[i] = merged[left] * (1 - weight) + merged[right] * weight;
  }
  return result;
}

function encodeWav(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let cursor = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(cursor, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    cursor += 2;
  }
  return buffer;
}

async function listenRecorded(session) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (_error) {
    state.listening = false;
    state.preferBrowser = true;
    onMishear();
    return;
  }
  const ctx = new AudioContext();
  await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const chunks = [];
  let heardSpeech = false;
  let closed = false;
  const started = performance.now();
  source.connect(processor);
  processor.connect(gain);
  gain.connect(ctx.destination);
  function closeAudio() {
    processor.onaudioprocess = null;
    processor.disconnect();
    source.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    ctx.close();
  }
  async function finish(send) {
    if (closed || session !== listenSession) return;
    closed = true;
    const rate = ctx.sampleRate;
    state.stop = null;
    closeAudio();
    state.listening = false;
    if (!send || !heardSpeech) {
      onMishear();
      return;
    }
    const samples = downsample(chunks, rate, 16000);
    const wav = encodeWav(samples, 16000);
    const bytes = new Uint8Array(wav);
    let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    state.busy = true;
    render();
    try {
      const response = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audioBase64: btoa(binary), dictionary: [] }),
      });
      const result = await response.json();
      state.busy = false;
      if (!result.text || result.engine !== "server") {
        state.preferBrowser = true;
        onMishear();
        return;
      }
      state.preferBrowser = false;
      onHeard(result.text);
    } catch (_error) {
      state.preferBrowser = true;
      onMishear();
    }
  }
  processor.onaudioprocess = (event) => {
    if (closed) return;
    const input = event.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(input));
    const now = performance.now();
    if (rmsOf(input) > 0.012) heardSpeech = true;
    if (!heardSpeech && now - started > 6000) finish(false);
    else if (now - started > 15000) finish(heardSpeech);
  };
  state.stop = () => finish(true);
}

async function boot() {
  const [config, patient] = await Promise.all([
    fetch("/api/config").then((res) => res.json()),
    fetch("/api/patient").then((res) => res.json()),
  ]);
  state.speechReady = Boolean(config.speechReady);
  state.preferBrowser = !state.speechReady;
  state.patient = patient;
  if (patient && patient.language) state.language = patient.language;
  state.visitDay = patient && patient.visitDay ? patient.visitDay : "";
  state.cards = patient ? await fetch("/api/cards").then((res) => res.json()) : [];
  state.medicines = patient ? await fetch("/api/medicines").then((res) => res.json()) : [];
  state.screen = patient ? "home" : "language";
  if (window.speechSynthesis) window.speechSynthesis.getVoices();
  render();
}

langBtn.addEventListener("click", openLanguage);
boot();
