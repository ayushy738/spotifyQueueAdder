const { MESSAGE_TYPES } = Ten4QueueConstants;

const els = {
  authPill: document.querySelector("#authPill"),
  loginButton: document.querySelector("#loginButton"),
  logoutButton: document.querySelector("#logoutButton"),
  autoQueue: document.querySelector("#autoQueue"),
  autoSaveToPlaylist: document.querySelector("#autoSaveToPlaylist"),
  autoLikeSongs: document.querySelector("#autoLikeSongs"),
  girlfriendName: document.querySelector("#girlfriendName"),
  senderWhitelist: document.querySelector("#senderWhitelist"),
  playlistName: document.querySelector("#playlistName"),
  cooldownSeconds: document.querySelector("#cooldownSeconds"),
  saveSettings: document.querySelector("#saveSettings"),
  manualLink: document.querySelector("#manualLink"),
  manualAddButton: document.querySelector("#manualAddButton"),
  retryButton: document.querySelector("#retryButton"),
  clearHistory: document.querySelector("#clearHistory"),
  history: document.querySelector("#history"),
  status: document.querySelector("#status")
};

document.addEventListener("DOMContentLoaded", refresh);
els.loginButton.addEventListener("click", () => send(MESSAGE_TYPES.AUTHENTICATE));
els.logoutButton.addEventListener("click", () => send(MESSAGE_TYPES.LOGOUT));
els.saveSettings.addEventListener("click", saveSettings);
els.manualAddButton.addEventListener("click", addManualLink);
els.retryButton.addEventListener("click", () => send(MESSAGE_TYPES.RETRY_FAILED));
els.clearHistory.addEventListener("click", () => send(MESSAGE_TYPES.CLEAR_HISTORY));
els.manualLink.addEventListener("keydown", (event) => {
  if (event.key === "Enter") addManualLink();
});

async function send(type, payload = {}) {
  setStatus("Working...");
  const response = await chrome.runtime.sendMessage({ type, ...payload });
  if (!response.ok) {
    setStatus(response.error || "Something went wrong.");
    return null;
  }
  render(response);
  setStatus("Saved.");
  return response;
}

async function refresh() {
  const state = await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.GET_STATE });
  render(state);
  setStatus("");
}

function render(state) {
  if (!state) return;
  const settings = state.settings || {};
  const authenticated = Boolean(state.authStatus?.isAuthenticated);

  els.authPill.textContent = authenticated ? "Connected" : "Not connected";
  els.authPill.classList.toggle("ok", authenticated);
  els.loginButton.classList.toggle("hidden", authenticated);
  els.logoutButton.classList.toggle("hidden", !authenticated);

  els.autoQueue.checked = Boolean(settings.autoQueue);
  els.autoSaveToPlaylist.checked = Boolean(settings.autoSaveToPlaylist);
  els.autoLikeSongs.checked = Boolean(settings.autoLikeSongs);
  els.girlfriendName.value = settings.girlfriendName || "";
  els.senderWhitelist.value = (settings.senderWhitelist || []).join(", ");
  els.playlistName.value = settings.playlistName || "Ten4Queue";
  els.cooldownSeconds.value = settings.cooldownSeconds ?? 90;
  els.retryButton.textContent = `Retry failed${state.retryCount ? ` (${state.retryCount})` : ""}`;
  renderHistory(state.history || []);
}

function renderHistory(history) {
  if (!history.length) {
    els.history.innerHTML = `<p class="empty">No queued songs yet.</p>`;
    return;
  }

  els.history.innerHTML = history.map((item) => {
    const artists = escapeHtml((item.artists || []).join(", ") || "Unknown artist");
    const name = escapeHtml(item.name || "Spotify track");
    const sender = escapeHtml(item.senderName || "Ten4Queue");
    const date = new Date(item.queuedAt).toLocaleString();
    const image = item.albumImage ? `<img src="${escapeHtml(item.albumImage)}" alt="">` : `<div class="art-fallback">LQ</div>`;
    return `
      <article class="history-item">
        ${image}
        <div>
          <strong>${name}</strong>
          <span>${artists}</span>
          <small>${sender} - ${date}</small>
        </div>
      </article>
    `;
  }).join("");
}

async function saveSettings() {
  const settings = {
    autoQueue: els.autoQueue.checked,
    autoSaveToPlaylist: els.autoSaveToPlaylist.checked,
    autoLikeSongs: els.autoLikeSongs.checked,
    girlfriendName: els.girlfriendName.value.trim(),
    senderWhitelist: els.senderWhitelist.value.split(",").map((name) => name.trim()).filter(Boolean),
    playlistName: els.playlistName.value.trim() || "Ten4Queue",
    cooldownSeconds: Math.max(0, Number(els.cooldownSeconds.value || 0))
  };
  await send(MESSAGE_TYPES.SAVE_SETTINGS, { settings });
}

async function addManualLink() {
  const link = els.manualLink.value.trim();
  if (!link) {
    setStatus("Paste a Spotify link first.");
    return;
  }
  const response = await send(MESSAGE_TYPES.ADD_MANUAL_LINK, { link });
  if (response?.results?.some((result) => result.queued)) els.manualLink.value = "";
}

function setStatus(message) {
  els.status.textContent = message;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;"
  })[char]);
}
