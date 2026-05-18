const Ten4QueueNotifier = (() => {
  async function showNotification(title, message, options = {}) {
    const notificationId = `Ten4Queue-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    try {
      await chrome.notifications.create(notificationId, {
        type: "basic",
        iconUrl: chrome.runtime.getURL("assets/icon128.png"),
        title,
        message,
        priority: options.priority ?? 1
      });
    } catch (error) {
      console.warn("Ten4Queue notification failed:", error);
    }
  }

  function queued(track, sender) {
    const name = track?.name || "Spotify track";
    const artist = track?.artists?.map((artistItem) => artistItem.name).join(", ") || "Unknown artist";
    return showNotification(`Queued from ${sender || "Ten4Queue"}:`, `${name} - ${artist}`);
  }

  function noActiveDevice() {
    return showNotification("Open Spotify to enable queueing.", "Start playback on any Spotify device, then try again.");
  }

  function authNeeded() {
    return showNotification("Ten4Queue needs Spotify login.", "Open the extension popup and connect Spotify.");
  }

  function apiError(message) {
    return showNotification("Ten4Queue could not queue the song.", message || "Spotify rejected the request.");
  }

  return { showNotification, queued, noActiveDevice, authNeeded, apiError };
})();
