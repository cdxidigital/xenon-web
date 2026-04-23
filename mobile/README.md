# Xenon Mobile — Expo App

React Native / Expo app for the Xenon Messenger. Shares the same backend as the web app.

## Status

This is a **working scaffold** covering the essential flows:

- ✅ PIN-based registration (creates identity, shows PIN)
- ✅ PIN-based login
- ✅ Persistent session via `expo-secure-store`
- ✅ Conversation list with unread badges + pull-to-refresh
- ✅ Real-time text messaging via WebSocket
- ✅ Start 1-to-1 DM by PIN
- ✅ Dark "Obsidian + Amber" theme matching web

## Important note on encryption

The web app performs **true client-side E2E encryption** using Web Crypto API (RSA-OAEP + AES-GCM).
React Native does not ship with Web Crypto. The mobile scaffold uses a **placeholder encryption stub** so the
backend contract is satisfied, but messages sent from the mobile app are *not* truly E2E encrypted.

**To add real native E2E** (planned in backlog):

```
npx expo install react-native-rsa-native react-native-get-random-values
```

Then replace `MOBILE_PLACEHOLDER` in `src/screens/ChatScreen.js` and the `public_key` in
`src/screens/AuthScreen.js` with real RSA-2048 key generation and per-message hybrid encryption
using the same wire format as `frontend/src/lib/crypto.js`.

## Running the app

```bash
cd /app/mobile
yarn install     # only if dependencies changed
npx expo start
```

Then:

- Press **w** to open in a web browser (quickest test)
- Press **a** for Android emulator (needs Android Studio)
- Press **i** for iOS simulator (Mac only, needs Xcode)
- Scan the QR code with the **Expo Go** app on your phone

## Backend URL

The backend URL lives in `app.json` at `expo.extra.backendUrl`. Point it at your deployment
or at `http://<your-laptop-ip>:8001` for local development.

## Next features (in order of priority)

1. Native RSA + AES hybrid encryption (real E2E)
2. File / image attachments (`expo-document-picker`, `expo-image-picker`)
3. Voice notes (`expo-av` recording)
4. Group chat creation screen
5. Disappearing-messages toggle
6. Push notifications (`expo-notifications`)
7. WebRTC audio / video calls (`react-native-webrtc`)
