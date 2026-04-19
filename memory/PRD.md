# Xenon Encrypt — PRD

## Original Problem Statement
> create web user interface for the application for https://github.com/cdxidigital/xenon-encrypt.git

The provided GitHub repository was **empty**, so the application was built from scratch based on the project name ("xenon-encrypt" → cryptography toolkit) after the user declined to clarify requirements.

## Product Vision
Xenon Encrypt is a **stateless, zero-knowledge cryptography toolkit** for developers and
security-minded users. Text, files and RSA keypairs are processed per-request — nothing is
persisted, nothing is tracked.

## User Personas
1. **Paranoid engineer** — wants to quickly encrypt a secret, a config file, or a credential before sharing it over a low-trust channel.
2. **Security learner** — experiments with symmetric (AES, ChaCha20) and asymmetric (RSA-OAEP) primitives to understand ciphertext structure.
3. **Ops / DevOps** — generates fresh RSA keypairs on demand; encrypts a small file for transit.

## Core Requirements (static)
- Symmetric text encryption/decryption (AES-256-GCM, ChaCha20-Poly1305) with PBKDF2-SHA256 (200k iter) passphrase-derived keys.
- Symmetric file encryption/decryption (≤ 25 MB) with the same `XENON1` binary token format.
- RSA-2048 keypair generation + RSA-OAEP-SHA256 encrypt/decrypt for short payloads (≤ 190 B).
- No database, no auth, no analytics — pure request-lifecycle crypto.
- Distinctive Brutalist/Swiss dark UI (acid-yellow #E5FF00 accent, Azeret Mono + IBM Plex Sans).

## Architecture
- **Backend**: FastAPI (`/app/backend/server.py`), `cryptography` library. All routes under `/api`.
- **Frontend**: React 19 single-page app (`/app/frontend/src/App.js`), axios, `@phosphor-icons/react`. Session log stored in `localStorage`.
- **Ciphertext token (files & text)**: `XENON1 (6B) | alg(1B) | salt(16B) | nonce(12B) | AEAD ciphertext+tag`
- **No MongoDB usage** — Mongo client from boilerplate left untouched (unused).

## Implemented (2026-01)
- `GET /api/` — health
- `GET /api/algorithms` — list
- `POST /api/encrypt/text`, `POST /api/decrypt/text`
- `POST /api/encrypt/file`, `POST /api/decrypt/file` (multipart → binary)
- `POST /api/keys/generate` — RSA-2048 PEM + SHA-256 fingerprint
- `POST /api/encrypt/rsa`, `POST /api/decrypt/rsa`
- Frontend: Header (sticky, status indicator, algorithm selector), Hero, Control Room grid (Config / Action Tabs / Session Log), Text panel, File panel with drag-and-drop, Keys panel (keypair gen + RSA round-trip), About section with stats, Toasts, password strength meter, show/hide toggle, wipe-session button.
- **Testing**: 16/16 backend API tests, all frontend flows verified (iteration 1).

## Prioritized Backlog
- **P1** — Support passphrase-protected private keys (import existing PEM + decrypt).
- **P1** — Signed URLs / shareable links (ciphertext goes in the URL fragment; nothing server-side).
- **P2** — Base64 / hex / raw binary output format toggle.
- **P2** — Streaming file encryption for >25 MB (chunked AEAD).
- **P2** — Hybrid mode: auto-RSA-wrap a random AES key so RSA works on any payload size.
- **P3** — QR code export of ciphertext for air-gapped transfer.
- **P3** — Optional PWA / offline mode using WebCrypto (zero-server variant).

## Next Action Items
- Gather user feedback on the visual theme (ask whether they prefer AES/ChaCha as default).
- Consider hybrid RSA+AES mode so the Keys tab stops being payload-size limited.
