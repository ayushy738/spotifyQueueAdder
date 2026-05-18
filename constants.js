const Ten4QueueConstants = {
  APP_NAME: "Ten4Queue",
  STORAGE_KEYS: {
    SETTINGS: "Ten4Queue_settings",
    AUTH: "Ten4Queue_auth",
    HISTORY: "Ten4Queue_history",
    PROCESSED: "Ten4Queue_processed_tracks",
    RETRY_QUEUE: "Ten4Queue_retry_queue",
    PLAYLIST_ID: "Ten4Queue_playlist_id"
  },
  DEFAULT_SETTINGS: {
    autoQueue: true,
    autoSaveToPlaylist: false,
    autoLikeSongs: false,
    girlfriendName: "",
    senderWhitelist: [],
    playlistName: "Ten4Queue",
    cooldownSeconds: 90
  },
  SPOTIFY: {
    CLIENT_ID: "PASTE_YOUR_SPOTIFY_CLIENT_ID_HERE",
    AUTH_URL: "https://accounts.spotify.com/authorize",
    TOKEN_URL: "https://accounts.spotify.com/api/token",
    API_BASE: "https://api.spotify.com/v1",
    SCOPES: [
      "user-modify-playback-state",
      "playlist-modify-private",
      "playlist-modify-public",
      "user-read-playback-state",
      "user-read-private",
      "user-library-modify"
    ]
  },
  MESSAGE_TYPES: {
    SPOTIFY_LINK_DETECTED: "Ten4Queue_SPOTIFY_LINK_DETECTED",
    ADD_MANUAL_LINK: "Ten4Queue_ADD_MANUAL_LINK",
    AUTHENTICATE: "Ten4Queue_AUTHENTICATE",
    LOGOUT: "Ten4Queue_LOGOUT",
    GET_STATE: "Ten4Queue_GET_STATE",
    SAVE_SETTINGS: "Ten4Queue_SAVE_SETTINGS",
    CLEAR_HISTORY: "Ten4Queue_CLEAR_HISTORY",
    RETRY_FAILED: "Ten4Queue_RETRY_FAILED"
  },
  HISTORY_LIMIT: 100,
  PROCESSED_LIMIT: 300,
  SPOTIFY_ID_REGEX: /^[A-Za-z0-9]{22}$/
};
