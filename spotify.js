const Ten4QueueSpotify = (() => {
  const { SPOTIFY } = Ten4QueueConstants;

  function redirectUri() {
    return chrome.identity.getRedirectURL("spotify");
  }

  function base64UrlEncode(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function randomString(length = 96) {
    const charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    const randomValues = new Uint8Array(length);
    crypto.getRandomValues(randomValues);
    return [...randomValues].map((value) => charset[value % charset.length]).join("");
  }

  async function sha256(value) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  }

  async function createCodeChallenge(verifier) {
    return base64UrlEncode(await sha256(verifier));
  }

  async function authenticateSpotify() {
    if (!SPOTIFY.CLIENT_ID || SPOTIFY.CLIENT_ID.includes("PASTE_")) {
      throw new Error("Set SPOTIFY.CLIENT_ID in constants.js before logging in.");
    }

    const verifier = randomString();
    const challenge = await createCodeChallenge(verifier);
    const state = randomString(32);
    const authUrl = new URL(SPOTIFY.AUTH_URL);
    authUrl.search = new URLSearchParams({
      client_id: SPOTIFY.CLIENT_ID,
      response_type: "code",
      redirect_uri: redirectUri(),
      scope: SPOTIFY.SCOPES.join(" "),
      code_challenge_method: "S256",
      code_challenge: challenge,
      state
    }).toString();

    const callbackUrl = await chrome.identity.launchWebAuthFlow({
      url: authUrl.toString(),
      interactive: true
    });

    const parsed = new URL(callbackUrl);
    const returnedState = parsed.searchParams.get("state");
    const error = parsed.searchParams.get("error");
    const code = parsed.searchParams.get("code");

    if (error) throw new Error(`Spotify authorization failed: ${error}`);
    if (!code || returnedState !== state) throw new Error("Spotify authorization failed state validation.");

    const token = await exchangeCodeForToken(code, verifier);
    return Ten4QueueStorage.saveAuth(token);
  }

  async function exchangeCodeForToken(code, verifier) {
    const response = await fetch(SPOTIFY.TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: SPOTIFY.CLIENT_ID,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri(),
        code_verifier: verifier
      })
    });
    return normalizeTokenResponse(await response.json(), response);
  }

  async function refreshAccessToken() {
    const auth = await Ten4QueueStorage.getAuth();
    if (!auth?.refreshToken) throw new Error("Missing Spotify refresh token.");

    const response = await fetch(SPOTIFY.TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: SPOTIFY.CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: auth.refreshToken
      })
    });

    const next = await normalizeTokenResponse(await response.json(), response, auth.refreshToken);
    return Ten4QueueStorage.saveAuth(next);
  }

  async function normalizeTokenResponse(body, response, fallbackRefreshToken) {
    if (!response.ok) {
      throw new Error(body?.error_description || body?.error || `Spotify token request failed (${response.status}).`);
    }

    return {
      accessToken: body.access_token,
      refreshToken: body.refresh_token || fallbackRefreshToken,
      tokenType: body.token_type || "Bearer",
      scope: body.scope || "",
      expiresAt: Date.now() + Math.max(0, (body.expires_in || 3600) - 60) * 1000
    };
  }

  async function getValidAccessToken() {
    let auth = await Ten4QueueStorage.getAuth();
    if (!auth?.accessToken) throw new Error("NOT_AUTHENTICATED");
    if (Date.now() >= auth.expiresAt) auth = await refreshAccessToken();
    return auth.accessToken;
  }

  async function apiFetch(path, options = {}, retry = true) {
    const accessToken = await getValidAccessToken();
    const response = await fetch(`${SPOTIFY.API_BASE}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });

    if (response.status === 401 && retry) {
      await refreshAccessToken();
      return apiFetch(path, options, false);
    }

    if (response.status === 204) return null;

    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const error = new Error(body?.error?.message || `Spotify API error (${response.status}).`);
      error.status = response.status;
      error.body = body;
      throw error;
    }
    return body;
  }

  async function getCurrentPlayback() {
    return apiFetch("/me/player", { method: "GET" });
  }

  async function getCurrentUser() {
    return apiFetch("/me", { method: "GET" });
  }

  async function getTrack(trackId) {
    return apiFetch(`/tracks/${encodeURIComponent(trackId)}`, { method: "GET" });
  }

  async function getAlbumTracks(albumId) {
    const body = await apiFetch(`/albums/${encodeURIComponent(albumId)}/tracks?limit=50`, { method: "GET" });
    return body?.items || [];
  }

  async function getPlaylistTracks(playlistId) {
    const body = await apiFetch(`/playlists/${encodeURIComponent(playlistId)}/tracks?limit=50`, { method: "GET" });
    return (body?.items || []).map((item) => item.track).filter(Boolean);
  }

  async function addToQueue(trackUri) {
    await apiFetch(`/me/player/queue?uri=${encodeURIComponent(trackUri)}`, { method: "POST" });
  }

  async function createPlaylistIfMissing() {
    const settings = await Ten4QueueStorage.getSettings();
    const existingId = await Ten4QueueStorage.getPlaylistId();
    if (existingId) return existingId;

    const user = await getCurrentUser();
    const playlist = await apiFetch(`/users/${encodeURIComponent(user.id)}/playlists`, {
      method: "POST",
      body: JSON.stringify({
        name: settings.playlistName || "Ten4Queue",
        public: false,
        description: "Songs captured by Ten4Queue."
      })
    });
    await Ten4QueueStorage.savePlaylistId(playlist.id);
    return playlist.id;
  }

  async function addTrackToPlaylist(trackUri) {
    const playlistId = await createPlaylistIfMissing();
    return apiFetch(`/playlists/${encodeURIComponent(playlistId)}/tracks`, {
      method: "POST",
      body: JSON.stringify({ uris: [trackUri] })
    });
  }

  async function likeTrack(trackId) {
    return apiFetch(`/me/tracks?ids=${encodeURIComponent(trackId)}`, { method: "PUT" });
  }

  function extractSpotifyItems(input) {
    if (!input || typeof input !== "string") return [];
    const values = new Set();
    const raw = input.replace(/[\u200B-\u200D\uFEFF]/g, " ");

    for (const match of raw.matchAll(/spotify:(track|album|playlist):([A-Za-z0-9]{22})/gi)) {
      values.add(`${match[1].toLowerCase()}:${match[2]}`);
    }

    for (const match of raw.matchAll(/https?:\/\/(?:open|play)\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|album|playlist)\/([A-Za-z0-9]{22})(?:[/?#][^\s<>"']*)?/gi)) {
      values.add(`${match[1].toLowerCase()}:${match[2]}`);
    }

    for (const match of raw.matchAll(/https?:\/\/spotify\.link\/[A-Za-z0-9/?#&=._%-]+/gi)) {
      values.add(`share:${match[0]}`);
    }

    return [...values].map((value) => {
      const [type, idOrUrl] = value.split(":");
      return type === "share" ? { type, url: value.slice("share:".length) } : { type, id: idOrUrl, uri: `spotify:${type}:${idOrUrl}` };
    });
  }

  return {
    authenticateSpotify,
    refreshAccessToken,
    getValidAccessToken,
    getCurrentPlayback,
    getTrack,
    getAlbumTracks,
    getPlaylistTracks,
    addToQueue,
    createPlaylistIfMissing,
    addTrackToPlaylist,
    likeTrack,
    extractSpotifyItems,
    resolveSpotifyShareLink
  };

  async function resolveSpotifyShareLink(url) {
    const response = await fetch(url, { method: "GET", redirect: "follow" });
    return response.url || url;
  }
})();
