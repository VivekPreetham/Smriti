const view = document.getElementById("view");

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function when(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function render(data) {
  if (!data) {
    view.innerHTML = `<p class="say">No patient yet.</p>`;
    return;
  }
  const phone = data.familyPhone
    ? `Family number ${escapeHtml(data.familyPhone)}.`
    : "No family number was saved, so no alert is sent.";
  const missed = data.doses.filter((dose) => dose.status === "missed");
  const missRows = missed.map((dose) => {
    const alert = dose.alerted ? "Alert sent." : "No alert sent.";
    const reason = dose.reason ? ` Reason: ${dose.reason}.` : "";
    return `<li class="miss">${escapeHtml(dose.name)} missed. ${escapeHtml(alert)}${escapeHtml(reason)} ${escapeHtml(when(dose.createdAt))}</li>`;
  }).join("");
  const week = data.doses.map((dose) => {
    const mark = dose.status === "taken" ? "ok" : "miss";
    return `<li class="${mark}">${escapeHtml(dose.name)}, ${escapeHtml(dose.status)}. ${escapeHtml(when(dose.createdAt))}</li>`;
  }).join("");
  const symptoms = data.symptoms.map((item) => `<li>${escapeHtml(item.summary)}</li>`).join("");
  const alerts = (data.alerts || []).map((item) => {
    const sent = item.alerted ? "Alert sent." : "No alert sent.";
    return `<li class="miss">${escapeHtml(item.summary)}. ${escapeHtml(sent)} ${escapeHtml(when(item.createdAt))}</li>`;
  }).join("");
  const block = (title, rows, empty) => `<section class="list-block"><h2>${title}</h2>${rows ? `<ul>${rows}</ul>` : `<p class="hint">${empty}</p>`}</section>`;
  view.innerHTML = `
    <p class="say">${escapeHtml(data.patientName)}</p>
    <p class="hint">${phone}</p>
    ${block("Alerts", alerts, "No alerts.")}
    ${block("Missed doses", missRows, "No missed doses.")}
    ${block("Last 7 days", week, "No doses in the last 7 days.")}
    ${block("Symptoms", symptoms, "No symptoms saved.")}`;
}

async function load() {
  const response = await fetch("/api/family");
  if (response.status === 404) {
    render(null);
    return;
  }
  if (!response.ok) return;
  render(await response.json());
}

load();
setInterval(load, 3000);
