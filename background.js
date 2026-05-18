importScripts("constants.js", "storage.js", "notifier.js", "spotify.js");

const { MESSAGE_TYPES } = Ten4QueueConstants;
const inFlightTracks = new Set();

chrome.runtime.onInstalled.addListener(async () => {
  const settings = await Ten4QueueStorage.getSettings();
  await Ten4QueueStorage.saveSettings(settings);
  await updateBadge();
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-auto-queue") return;
  const settings = await Ten4QueueStorage.getSettings();
  const next = await Ten4QueueStorage.saveSettings({ autoQueue: !settings.autoQueue });
  chrome.action.setBadgeText({ text: next.autoQueue ? "ON" : "OFF" });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then((response) => sendResponse({ ok: true, ...response }))
    .catch((error) => {
      console.error("Ten4Queue background error:", error);
      sendResponse({ ok: false, error: error.message || String(error) });
    });
  return true;
});

async function handleMessage(message, sender) {
  switch (message?.type) {
    case MESSAGE_TYPES.AUTHENTICATE:
      await Ten4QueueSpotify.authenticateSpotify();
      return getState();
    case MESSAGE_TYPES.LOGOUT:
      await Ten4QueueStorage.clearAuth();
      await updateBadge();
      return getState();
    case MESSAGE_TYPES.GET_STATE:
      return getState();
    case MESSAGE_TYPES.SAVE_SETTINGS:
      await Ten4QueueStorage.saveSettings(message.settings || {});
      await updateBadge();
      return getState();
    case MESSAGE_TYPES.CLEAR_HISTORY:
      await Ten4QueueStorage.clearHistory();
      await updateBadge();
      return getState();
    case MESSAGE_TYPES.ADD_MANUAL_LINK:
      return processInput(message.link, { senderName: "Manual add", source: "popup", force: true });
    case MESSAGE_TYPES.SPOTIFY_LINK_DETECTED:
      return processInput(message.text || message.link, {
        senderName: message.senderName,
        messageId: message.messageId,
        source: sender?.tab?.url || "content-script"
      });
    case MESSAGE_TYPES.RETRY_FAILED:
      return retryFailedItems();
    default:
      throw new Error("Unknown Ten4Queue message.");
  }
}

async function getState() {
  const [settings, auth, history, retryQueue] = await Promise.all([
    Ten4QueueStorage.getSettings(),
    Ten4QueueStorage.getAuth(),
    Ten4QueueStorage.getHistory(),
    Ten4QueueStorage.getRetryQueue()
  ]);

  return {
    settings,
    authStatus: {
      isAuthenticated: Boolean(auth?.accessToken),
      expiresAt: auth?.expiresAt || null
    },
    history,
    retryCount: retryQueue.length
  };
}

async function processInput(input, context = {}) {
  const settings = await Ten4QueueStorage.getSettings();
  if (!context.force && !settings.autoQueue) return { skipped: true, reason: "Auto queue is off." };

  const senderAllowed = context.force || isAllowedSender(context.senderName, settings);
  if (!senderAllowed) return { skipped: true, reason: "Sender did not match filter." };

  let items = Ten4QueueSpotify.extractSpotifyItems(input);
  if (!items.length) return { skipped: true, reason: "No supported Spotify link found." };

  const tracks = await expandItemsToTracks(items);
  const results = [];

  for (const track of tracks) {
    const result = await processTrack(track, settings, context);
    results.push(result);
  }

  await updateBadge();
  return { results };
}

function isAllowedSender(senderName, settings) {
  const sender = normalizeName(senderName);
  const primary = normalizeName(settings.girlfriendName);
  const whitelist = (settings.senderWhitelist || []).map(normalizeName).filter(Boolean);

  if (!primary && !whitelist.length) return true;
  return Boolean(sender) && (sender === primary || whitelist.includes(sender));
}

function normalizeName(value = "") {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

async function expandItemsToTracks(items) {
  const tracks = [];
  for (const item of items) {
    if (item.type === "share") {
      const resolvedUrl = await Ten4QueueSpotify.resolveSpotifyShareLink(item.url);
      tracks.push(...await expandItemsToTracks(Ten4QueueSpotify.extractSpotifyItems(resolvedUrl)));
      continue;
    }

    if (item.type === "track") {
      tracks.push({ id: item.id, uri: item.uri, type: "track" });
      continue;
    }

    if (item.type === "album") {
      const albumTracks = await Ten4QueueSpotify.getAlbumTracks(item.id);
      tracks.push(...albumTracks.map((track) => ({ ...track, type: "track" })));
      continue;
    }

    if (item.type === "playlist") {
      const playlistTracks = await Ten4QueueSpotify.getPlaylistTracks(item.id);
      tracks.push(...playlistTracks.map((track) => ({ ...track, type: "track" })));
    }
  }
  return tracks.filter((track) => track?.uri?.startsWith("spotify:track:"));
}

async function processTrack(track, settings, context) {
  const trackId = track.id || track.uri.split(":").pop();
  const messagePart = context.messageId || "manual";
  const dedupeKey = `${messagePart}:${trackId}`;
  const trackCooldownKey = `track:${trackId}`;

  if (inFlightTracks.has(trackCooldownKey)) return { queued: false, skipped: true, reason: "Already queueing." };
  if (await Ten4QueueStorage.isProcessed(dedupeKey)) return { queued: false, skipped: true, reason: "Message already processed." };
  if (!context.force && await Ten4QueueStorage.isProcessed(trackCooldownKey, settings.cooldownSeconds)) {
    return { queued: false, skipped: true, reason: "Track cooldown active." };
  }

  inFlightTracks.add(trackCooldownKey);
  try {
    let fullTrack = track.name ? track : await Ten4QueueSpotify.getTrack(trackId);
    await Ten4QueueSpotify.addToQueue(fullTrack.uri);

    if (settings.autoSaveToPlaylist) await Ten4QueueSpotify.addTrackToPlaylist(fullTrack.uri);
    if (settings.autoLikeSongs) await Ten4QueueSpotify.likeTrack(trackId);

    await Ten4QueueStorage.markProcessed(dedupeKey, { trackId, source: context.source });
    await Ten4QueueStorage.markProcessed(trackCooldownKey, { trackId, source: context.source });

    const historyEntry = {
      id: `${Date.now()}-${trackId}`,
      trackId,
      uri: fullTrack.uri,
      name: fullTrack.name,
      artists: fullTrack.artists?.map((artist) => artist.name) || [],
      albumImage: fullTrack.album?.images?.[2]?.url || fullTrack.album?.images?.[0]?.url || "",
      senderName: context.senderName || "Ten4Queue",
      source: context.source || "unknown",
      queuedAt: Date.now(),
      savedToPlaylist: Boolean(settings.autoSaveToPlaylist),
      liked: Boolean(settings.autoLikeSongs)
    };
    await Ten4QueueStorage.addHistory(historyEntry);
    await Ten4QueueNotifier.queued(fullTrack, context.senderName || "Ten4Queue");
    return { queued: true, track: historyEntry };
  } catch (error) {
    await handleQueueError(error, { track, settings, context });
    return { queued: false, error: error.message, status: error.status };
  } finally {
    inFlightTracks.delete(trackCooldownKey);
  }
}

async function handleQueueError(error, retryItem) {
  if (error.message === "NOT_AUTHENTICATED") {
    await Ten4QueueNotifier.authNeeded();
    return;
  }

  if (error.status === 404 || error.status === 403) {
    await Ten4QueueNotifier.noActiveDevice();
    await Ten4QueueStorage.enqueueRetry(retryItem);
    return;
  }

  if (error.status === 429) {
    await Ten4QueueNotifier.apiError("Spotify rate limited the request. I saved it for retry.");
    await Ten4QueueStorage.enqueueRetry(retryItem);
    return;
  }

  await Ten4QueueNotifier.apiError(error.message);
}

async function retryFailedItems() {
  const queue = await Ten4QueueStorage.getRetryQueue();
  const due = queue.filter((item) => !item.retryAt || item.retryAt <= Date.now());
  const pending = queue.filter((item) => item.retryAt && item.retryAt > Date.now());

  await Ten4QueueStorage.saveRetryQueue(pending);
  for (const item of due) {
    await processTrack(item.track, item.settings || await Ten4QueueStorage.getSettings(), { ...item.context, force: true });
  }

  return getState();
}

async function updateBadge() {
  const [settings, history] = await Promise.all([Ten4QueueStorage.getSettings(), Ten4QueueStorage.getHistory()]);
  await chrome.action.setBadgeBackgroundColor({ color: settings.autoQueue ? "#1DB954" : "#6B7280" });
  await chrome.action.setBadgeText({ text: settings.autoQueue ? String(Math.min(history.length, 99)) : "OFF" });
}
