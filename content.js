(() => {
  const { MESSAGE_TYPES } = Ten4QueueConstants;
  const processedNodes = new WeakSet();
  const processedFingerprints = new Set();
  let scheduled = false;

  scanDocument();
  startObserver();

  function startObserver() {
    const observer = new MutationObserver((mutations) => {
      let hasNewNodes = false;
      for (const mutation of mutations) {
        if (mutation.addedNodes?.length) {
          hasNewNodes = true;
          break;
        }
      }
      if (hasNewNodes) scheduleScan();
    });

    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function scheduleScan() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scanDocument();
    });
  }

  function scanDocument() {
    const candidates = document.querySelectorAll("div[role='row'], div[data-id], div.message-in, div.message-out, [data-pre-plain-text]");
    candidates.forEach(scanMessageNode);
  }

  function scanMessageNode(node) {
    if (!node || processedNodes.has(node)) return;

    const text = node.innerText || node.textContent || "";
    if (!hasSpotifyLink(text, node)) return;

    const senderName = parseSenderName(node);
    const messageId = node.getAttribute("data-id") || fingerprint(text, senderName);
    const fingerprintKey = `${messageId}:${text.slice(0, 180)}`;
    if (processedFingerprints.has(fingerprintKey)) return;

    processedNodes.add(node);
    processedFingerprints.add(fingerprintKey);
    trimProcessedCache();

    chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.SPOTIFY_LINK_DETECTED,
      text: collectMessageTextAndLinks(node),
      senderName,
      messageId
    }).catch((error) => console.debug("Ten4Queue message send failed:", error));
  }

  function hasSpotifyLink(text, node) {
    if (/spotify:(track|album|playlist):[A-Za-z0-9]{22}/i.test(text)) return true;
    if (/https?:\/\/(?:open|play)\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|album|playlist)\/[A-Za-z0-9]{22}/i.test(text)) return true;
    if (/https?:\/\/spotify\.link\//i.test(text)) return true;
    return Boolean([...node.querySelectorAll("a[href*='spotify']")].length);
  }

  function collectMessageTextAndLinks(node) {
    const links = [...node.querySelectorAll("a[href]")]
      .map((anchor) => anchor.href)
      .filter((href) => /spotify/i.test(href));
    return `${node.innerText || node.textContent || ""}\n${links.join("\n")}`;
  }

  function parseSenderName(node) {
    const prePlain = node.querySelector("[data-pre-plain-text]")?.getAttribute("data-pre-plain-text")
      || node.getAttribute("data-pre-plain-text");
    if (prePlain) {
      const match = prePlain.match(/\]\s*([^:]+):/);
      if (match?.[1]) return match[1].trim();
    }

    const copyable = node.querySelector(".copyable-text")?.getAttribute("data-pre-plain-text");
    if (copyable) {
      const match = copyable.match(/\]\s*([^:]+):/);
      if (match?.[1]) return match[1].trim();
    }

    const labelled = node.querySelector("[aria-label]");
    if (labelled?.getAttribute("aria-label")) {
      const label = labelled.getAttribute("aria-label");
      const match = label.match(/(?:from|sender)\s+([^,]+)/i);
      if (match?.[1]) return match[1].trim();
    }

    const nearby = node.closest("[data-id]")?.querySelector("span[dir='auto']")?.textContent;
    return nearby?.trim() || "";
  }

  function fingerprint(text, senderName) {
    let hash = 0;
    const value = `${senderName}|${text}`;
    for (let i = 0; i < value.length; i += 1) {
      hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0;
    }
    return `wa-${Math.abs(hash)}`;
  }

  function trimProcessedCache() {
    if (processedFingerprints.size <= 500) return;
    const keep = [...processedFingerprints].slice(-250);
    processedFingerprints.clear();
    keep.forEach((value) => processedFingerprints.add(value));
  }
})();
