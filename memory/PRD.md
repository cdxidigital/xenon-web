# Xenon Messenger — PRD

## Original Problem Statement
> create web user interface for the application for https://github.com/cdxidigital/xenon-encrypt.git
> (then user pivoted) → "change the ui/ux design" → "it needs to be the web ui for the mobile application" → "create the mobile and web messengers"

The repo at `cdxidigital/xenon-encrypt` is empty, so we built the product from scratch based on the user's stated scope.

## Session History
| Date | What happened |
|---|---|
| 2026-01 (iter 1) | Built a Brutalist "Xenon Encrypt" toolkit (AES-GCM / ChaCha20 / RSA-2048). 16/16 backend + 100% frontend tests. |
| 2026-01 (iter 2) | **Full pivot to "Xenon Messenger"** — BBM-style end-to-end encrypted web+mobile messenger. Previous UI completely replaced. 30/30 backend + 95% frontend tests. |
| 2026-01 (iter 3) | Deployment readiness hardening — batched N+1 queries, removed Expo scaffold from deployable tree, cleaned `.gitignore`. Deployment agent verdict: **PASS**. |
| 2026-01 (iter 4) | **Mobile-only refactor** — stripped desktop layout, PWA manifest + icons, phone-frame preview on desktop. Deployment agent verdict: **PASS**. |
| 2026-01 (iter 5) | **QR onboarding** — profile shows scan-friendly QR, deep-link `?add=PIN` auto-opens DM. |
| 2026-01 (iter 6) | **Future-proof pack** — in-app QR scanner (with permission fallback), smart URL parser (https / xenon:// / web+xenon://), Signal-style safety numbers per DM, download QR as PNG (error-correction level H), account key backup/restore (export/import JSON), PWA shortcuts + share target + protocol handler, home-screen unread badge + browser title count. Deployment agent verdict: **PASS**. |

## User Choices (verbatim)
- **Core concept**: End-to-end encrypted chat + disappearing messages (Signal + Confide hybrid)
- **Features**: All — 1-to-1 DMs, group chats, file/image sharing, voice notes, video/audio calls, read receipts, typing indicators, disappearing messages
- **Authentication**: "like the original BBM pins" — 8-char alphanumeric PIN + password, no email, no phone
- **Mobile**: React Native / Expo app alongside the web (option b)
- **Replace** existing encryption-tool UI entirely

## User Personas
1. **Privacy-conscious individual** — wants WhatsApp-level UX with Signal-grade encryption and no phone-number requirement.
2. **Group coordinator** — running a private team/committee where everyone is identified by a PIN, not email.
3. **BBM nostalgic** — specifically wants PIN-based contact addition.

## Architecture
- **Backend**: FastAPI + MongoDB (motor), JWT (HS256, 7-day) Bearer auth, bcrypt password hashing (cost 10), WebSocket for real-time (`/api/ws?token=…`).
- **Web frontend**: React 19 + react-router-dom 7 + Tailwind + phosphor-icons/lucide-react.
- **Mobile**: Expo 51 (React Native 0.74) scaffold in `/app/mobile/` with React Navigation.
- **E2E encryption (web)**: Each user has an RSA-OAEP-SHA256 2048-bit keypair. Private key generated in-browser via Web Crypto API and stored in `localStorage` only. Messages are hybrid-encrypted: a fresh AES-256-GCM session key encrypts plaintext, then the AES key is wrapped to every recipient's RSA public key. The server sees only ciphertext + envelopes.
- **E2E encryption (mobile)**: Not yet — placeholder encryption until native RSA lib added. Clearly labeled in README.

### Backend routes (all under `/api`)
| Path | Method | Purpose |
|---|---|---|
| `/auth/register` | POST | username+password+public_key → server generates PIN, returns token + user |
| `/auth/login` | POST | pin+password → token + user |
| `/auth/me` | GET | Current user |
| `/users/by-pin/{pin}` | GET | Lookup by PIN |
| `/contacts` | GET | List contacts |
| `/contacts/add` | POST | Add by PIN (auto-reciprocating) |
| `/contacts/{id}` | DELETE | Remove contact |
| `/conversations` | GET | List convs with last message + unread count |
| `/conversations/dm` | POST | Create/find DM (idempotent) |
| `/conversations/group` | POST | Create group |
| `/conversations/{id}` | GET | Get one conv |
| `/conversations/{id}/disappearing` | PATCH | Set TTL seconds |
| `/conversations/{id}/messages` | GET | History |
| `/conversations/{id}/messages` | POST | Send E2E-encrypted message |
| `/conversations/{id}/read` | POST | Mark all as read |
| `/uploads` | POST | Upload attachment (≤10 MB) |
| `/uploads/{id}` | GET | Download attachment (requires auth + access) |
| `/ws?token=` | WS | Real-time events: `presence.snapshot`, `presence`, `typing`, `message.new`, `message.read`, `conversation.update`, `pong` |

### Core collections
- `users` — id, username, pin (unique), password_hash, public_key, avatar_color, created_at, last_seen
- `contacts` — id, owner_id, contact_id (unique compound index)
- `conversations` — id, type (dm|group), name, members[], admin_id, disappearing_seconds, last_message_at
- `messages` — id, conversation_id, sender_id, kind (text|image|file|voice), ciphertext, iv, encrypted_keys (map), attachment_id?, duration_ms?, created_at, read_by[], disappearing_seconds, expires_at? (with TTL index)
- `attachments` — id, owner_id, mime, filename, size, data_b64

## Implemented (2026-01)
- Web: PIN auth (register/login/logout), contact add by PIN with auto-reciprocation, 1-to-1 DMs, group chats, text messaging with E2E RSA+AES hybrid encryption, typing indicators, presence, read receipts (single/double check), disappearing messages with countdown, image attachments, file attachments, voice notes (MediaRecorder → WebM/Opus → playback with pseudo-waveform), profile dialog with PIN copy, responsive sidebar collapse on mobile, emoji picker, real-time via WebSocket.
- **QR-code share sheet (iter 5)**: profile dialog now has a "Show QR" button that renders a giant SVG QR encoding `https://<host>/?add=<PIN>`. Native share-sheet on mobile, fallback to clipboard on desktop. Scanning the QR opens the web app with `?add=PIN`; if signed in, auto-creates the DM; if not, the PIN is held in localStorage and the DM opens right after sign-up/sign-in.
- Mobile (Expo source in `/app/memory/MOBILE_APP_GUIDE.md`): PIN auth, conv list, basic chat, server-relay encryption placeholder.
- Testing: 30/30 backend API tests passed, 95% frontend E2E coverage, only minor non-code issues flagged.

## Known non-blockers
- **WebSocket in preview environment** occasionally drops (Cloudflare/proxy limitation, not a code bug — server endpoint works). Polling-fallback could be added.
- **Mobile app encryption is placeholder**. Needs `react-native-rsa-native` + `react-native-get-random-values` to achieve parity with web.
- **Attachments currently stored plaintext on server** (only message metadata is E2E). Proper flow needs client-side encryption of bytes before upload.

## Prioritized Backlog
### P0 (next iteration)
- **Voice & video calls** — WebRTC + signaling over WS + TURN server.
- **Native E2E on mobile** — real RSA/AES crypto in Expo, shared wire format with web.

### P1
- Client-side encryption of attachment bytes (true E2E for files).
- Multi-device support — sync private key across devices via a password-wrapped backup.
- Message reactions + replies + forward.
- Message search (over decrypted plaintext in client).
- Push notifications (web-push + Expo push).

### P2
- Message edits / deletions with receipts.
- Status/Stories (disappearing broadcasts).
- Stickers / GIFs.
- Starred messages, pinned conversations.
- Admin controls for groups (kick, promote, group icon).
- Account recovery via social-recovery (M-of-N trusted contacts).

### P3
- Desktop Electron wrapper.
- Public channels / broadcast lists.
- Custom themes.

## Next Action Items (for the user)
1. Review the demo: register at `/auth`, generate your PIN, copy it, share with a friend, start a chat.
2. Decide on priority between voice/video calls vs native mobile E2E — both are deep features.
3. If calls are picked: provide/confirm a TURN server (can be `coturn` self-hosted or Twilio/Cloudflare Calls).
