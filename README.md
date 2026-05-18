# Ten4Queue

Ten4Queue is a Manifest V3 Chrome and Edge extension that watches WhatsApp Web for Spotify links from a configured sender and adds matching tracks to your Spotify queue. It also has a manual paste box in the popup for sending a Spotify link directly to the queue.



## Features

- Detects Spotify track links inside dynamically loaded WhatsApp Web messages.
- Filters messages by a configurable sender name and optional whitelist.
- Supports `https://open.spotify.com/track/...`, localized open.spotify.com URLs, `spotify:track:...`, and `spotify.link/...` mobile shares.
- Adds tracks to the Spotify playback queue with Authorization Code + PKCE.
- Refreshes Spotify access tokens automatically.
- Prevents duplicate message processing and repeated queueing with local caches and cooldowns.
- Stores queue history locally in `chrome.storage.local`.
- Shows Chrome notifications when tracks are queued or when Spotify needs attention.
- Optional auto-save to a private playlist.
- Optional auto-like songs.
- Configurable playlist name.
- Album and playlist links are expanded to their first 50 tracks.
- Badge counter, retry queue, sender whitelist, and keyboard shortcut for auto-queue toggle.

## File Map

- `manifest.json` - Manifest V3 permissions, content script, service worker, and command setup.
- `constants.js` - Shared app constants, Spotify scopes, default settings, and message names.
- `background.js` - Service worker for auth, queueing, playlist saves, retries, notifications, and badge updates.
- `content.js` - WhatsApp Web MutationObserver scanner.
- `spotify.js` - PKCE, token refresh, link parsing, and Spotify Web API calls.
- `storage.js` - Settings, auth, history, duplicate cache, retry queue, and playlist persistence.
- `notifier.js` - Chrome notification helpers.
- `popup.html` - Extension popup markup.
- `popup.js` - Popup state, settings, login, manual add, retry, and history UI.
- `styles.css` - Minimal modern dark popup styling.
- `assets/*.svg` - Extension and notification icons.
- `mock-ui.svg` - Example screenshot/mock UI.

## Create A Spotify Developer App

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Create an app named `Ten4Queue`.
3. Copy the app's Client ID.
4. In this repo, open `constants.js` and replace:

```js
CLIENT_ID: "PASTE_YOUR_SPOTIFY_CLIENT_ID_HERE"
```

5. Load the unpacked extension once, then open the extension details page in Chrome or Edge and copy its extension ID.
6. Add this redirect URI in the Spotify app settings:

```text
https://<YOUR_EXTENSION_ID>.chromiumapp.org/spotify
```

For example:

```text
https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/spotify
```

7. Save the Spotify app settings.

The extension uses Spotify's Authorization Code Flow with PKCE through `chrome.identity.launchWebAuthFlow`. Spotify's PKCE tutorial shows the token request with `grant_type=authorization_code`, `redirect_uri`, and `code_verifier`; the queue API requires `user-modify-playback-state`; playlist additions require `playlist-modify-private` or `playlist-modify-public`.

References:

- [Spotify PKCE flow](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow)
- [Spotify Add Item to Playback Queue](https://developer.spotify.com/documentation/web-api/reference/add-to-queue)
- [Spotify Add Items to Playlist](https://developer.spotify.com/documentation/web-api/reference/add-items-to-playlist)

## Load The Extension

1. Open `chrome://extensions` or `edge://extensions`.
2. Turn on Developer mode.
3. Click Load unpacked.
4. Select this folder:

```text
D:\New folder (2)\spotifyExtension
```

5. Pin Ten4Queue to the toolbar.
6. Open the popup and click Connect Spotify.
7. Set the exact WhatsApp sender name you want to allow.
8. Open WhatsApp Web and keep Spotify open on an active device.

Spotify's queue endpoint requires an active Spotify device and Spotify Premium. If no active device is available, Ten4Queue shows: `Open Spotify to enable queueing.`

## Manual Add

Paste any supported Spotify track URL or URI into the Add Spotify link field in the popup and press Add to queue. This bypasses the sender filter but still uses duplicate/cooldown protection only when appropriate.

## WhatsApp Sender Matching

Ten4Queue reads WhatsApp's message metadata when available, especially `data-pre-plain-text`, which usually contains the sender name. The filter is exact after trimming whitespace and normalizing case.

If detection seems too strict:

- Confirm the sender name exactly matches WhatsApp Web.
- Add alternate names in Sender whitelist.
- Leave the main sender field blank to allow any sender while testing.

## Security Notes

- No client secret is used. Browser extensions are public clients, so PKCE is the correct flow.
- Tokens are stored in `chrome.storage.local`; do not publish a build that contains personal tokens.
- The Spotify Client ID is public by design, but keep your Spotify app dashboard access private.
- Host permissions are scoped to WhatsApp Web, Spotify API/accounts/open links, and mobile `spotify.link` redirects.
- The content script only sends detected Spotify link text and parsed sender metadata to the service worker.

## Limitations

- Spotify queue control requires Premium and an active playback device.
- Album and playlist link support queues the first 50 tracks to keep the extension responsive.
- WhatsApp Web markup changes can affect sender parsing. The scanner uses multiple fallbacks, but WhatsApp is React-driven and not a stable public API.
- `spotify.link` support depends on being able to resolve the redirect to an `open.spotify.com` URL.

## Future Improvements

- Add an options page for deeper sender rules and import/export settings.
- Add per-sender playlists.
- Add a richer retry scheduler with exponential backoff.
- Add support for other chat sites.
- Add a queue preview before expanding playlist links.
- Add tests with mocked Chrome and Spotify APIs.
