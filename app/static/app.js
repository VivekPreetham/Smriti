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
  wisprConfigured: false,
  preferBrowser: true,
  patient: null,
  name: "",
  phone: "",
  heard: "",
  failures: 0,
  listening: false,
  busy: false,
  engineLabel: "Browser",
  stop: null,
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

function speak(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "hi-IN";
  utterance.rate = 0.92;
  const voice = window.speechSynthesis.getVoices().find((item) =>
    item.lang && item.lang.toLowerCase().startsWith("hi")
  );
  if (voice) utterance.voice = voice;
  window.speechSynthesis.speak(utterance);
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
    <p class="engine">Sunne wala: ${escapeHtml(state.engineLabel)}</p>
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
    home: "SMRITI ko batao",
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
    const heard = state.heard ? `<p class="heard">Aapne kaha: ${escapeHtml(state.heard)}</p>` : `<p class="hint">Abhi sirf setup hai. Baat save nahi hogi.</p>`;
    body = `${heard}${micButton("Boliye")}<button type="button" id="reset" class="text-btn">Dobara shuru</button>`;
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

function onHeard(text, engine) {
  state.engineLabel = engine;
  state.heard = text;
  state.listening = false;
  state.busy = false;
  if (engine === "Wispr Flow") state.preferBrowser = false;
  if (state.screen === "home") {
    state.failures = 0;
    render();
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
  }
}

function submitTyped() {
  const input = document.getElementById("typed");
  if (!input) return;
  onHeard(input.value, state.engineLabel);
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
  const useBrowser = state.preferBrowser || !state.wisprConfigured;
  state.engineLabel = useBrowser ? "Browser" : "Wispr Flow";
  const engine = view.querySelector(".engine");
  if (engine) engine.textContent = `Sunne wala: ${state.engineLabel}`;
  if (useBrowser) listenBrowser(session);
  else listenWispr(session);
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
    if (!value) onMishear();
    else onHeard(value, "Browser");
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

async function listenWispr(session) {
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
      if (!result.text || result.engine !== "wispr") {
        state.preferBrowser = true;
        state.engineLabel = "Browser";
        onMishear();
        return;
      }
      state.preferBrowser = false;
      onHeard(result.text, "Wispr Flow");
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
  state.wisprConfigured = Boolean(config.wisprConfigured);
  state.preferBrowser = !state.wisprConfigured;
  state.engineLabel = state.wisprConfigured ? "Wispr Flow" : "Browser";
  state.patient = patient;
  if (patient && patient.language) state.language = patient.language;
  state.screen = patient ? "home" : "language";
  if (window.speechSynthesis) window.speechSynthesis.getVoices();
  render();
}

langBtn.addEventListener("click", openLanguage);
boot();
