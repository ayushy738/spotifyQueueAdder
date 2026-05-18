const Ten4QueueStorage = (() => {
  const { STORAGE_KEYS, DEFAULT_SETTINGS, HISTORY_LIMIT, PROCESSED_LIMIT } = Ten4QueueConstants;

  function chromeGet(keys) {
    return chrome.storage.local.get(keys);
  }

  function chromeSet(items) {
    return chrome.storage.local.set(items);
  }

  async function getSettings() {
    const data = await chromeGet(STORAGE_KEYS.SETTINGS);
    return { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEYS.SETTINGS] || {}) };
  }

  async function saveSettings(partial) {
    const settings = { ...(await getSettings()), ...partial };
    await chromeSet({ [STORAGE_KEYS.SETTINGS]: settings });
    return settings;
  }

  async function getAuth() {
    const data = await chromeGet(STORAGE_KEYS.AUTH);
    return data[STORAGE_KEYS.AUTH] || null;
  }

  async function saveAuth(auth) {
    await chromeSet({ [STORAGE_KEYS.AUTH]: auth });
    return auth;
  }

  async function clearAuth() {
    await chrome.storage.local.remove([STORAGE_KEYS.AUTH]);
  }

  async function getHistory() {
    const data = await chromeGet(STORAGE_KEYS.HISTORY);
    return data[STORAGE_KEYS.HISTORY] || [];
  }

  async function addHistory(entry) {
    const history = await getHistory();
    const next = [entry, ...history].slice(0, HISTORY_LIMIT);
    await chromeSet({ [STORAGE_KEYS.HISTORY]: next });
    return next;
  }

  async function clearHistory() {
    await chromeSet({ [STORAGE_KEYS.HISTORY]: [] });
  }

  async function getProcessed() {
    const data = await chromeGet(STORAGE_KEYS.PROCESSED);
    return data[STORAGE_KEYS.PROCESSED] || {};
  }

  async function markProcessed(key, metadata = {}) {
    const processed = await getProcessed();
    processed[key] = { ...metadata, timestamp: Date.now() };
    const sorted = Object.entries(processed)
      .sort((a, b) => b[1].timestamp - a[1].timestamp)
      .slice(0, PROCESSED_LIMIT);
    await chromeSet({ [STORAGE_KEYS.PROCESSED]: Object.fromEntries(sorted) });
  }

  async function isProcessed(key, cooldownSeconds = 0) {
    const processed = await getProcessed();
    const item = processed[key];
    if (!item) return false;
    if (!cooldownSeconds) return true;
    return Date.now() - item.timestamp < cooldownSeconds * 1000;
  }

  async function getRetryQueue() {
    const data = await chromeGet(STORAGE_KEYS.RETRY_QUEUE);
    return data[STORAGE_KEYS.RETRY_QUEUE] || [];
  }

  async function saveRetryQueue(items) {
    await chromeSet({ [STORAGE_KEYS.RETRY_QUEUE]: items.slice(0, 50) });
  }

  async function enqueueRetry(item) {
    const current = await getRetryQueue();
    await saveRetryQueue([{ ...item, retryAt: Date.now() + 60000 }, ...current]);
  }

  async function getPlaylistId() {
    const data = await chromeGet(STORAGE_KEYS.PLAYLIST_ID);
    return data[STORAGE_KEYS.PLAYLIST_ID] || null;
  }

  async function savePlaylistId(id) {
    await chromeSet({ [STORAGE_KEYS.PLAYLIST_ID]: id });
  }

  return {
    getSettings,
    saveSettings,
    getAuth,
    saveAuth,
    clearAuth,
    getHistory,
    addHistory,
    clearHistory,
    getProcessed,
    markProcessed,
    isProcessed,
    getRetryQueue,
    saveRetryQueue,
    enqueueRetry,
    getPlaylistId,
    savePlaylistId
  };
})();
