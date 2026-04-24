/**
 * App-wide constants.
 *
 * Keeping these in one file makes it trivial to adjust limits, review security
 * parameters, and avoid scattered "magic numbers" in components.
 */

// --- Crypto ----------------------------------------------------------------
/** RSA key size in bits. 2048 is the minimum considered safe for modern use. */
export const RSA_MODULUS_BITS = 2048;
/** AES key size in bits. 256 is maximum strength for AES-GCM. */
export const AES_KEY_BITS = 256;
/** AES-GCM IV length in bytes (NIST recommended: 12). */
export const AES_GCM_IV_BYTES = 12;
/** Iterations of SHA-256 when deriving a conversation safety number. */
export const SAFETY_NUMBER_STRETCH_ITERATIONS = 4;

// --- Uploads & media -------------------------------------------------------
/** Maximum per-file upload size (10 MB). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Maximum voice note duration in seconds. */
export const MAX_VOICE_RECORDING_SECONDS = 120;

// --- Networking ------------------------------------------------------------
/** HTTP request timeout for axios in milliseconds. */
export const API_TIMEOUT_MS = 30_000;
/** Interval for WebSocket keepalive pings in milliseconds. */
export const WS_KEEPALIVE_INTERVAL_MS = 30_000;
/** Random jitter applied to keepalive so many clients do not ping at once. */
export const WS_KEEPALIVE_JITTER_MS = 5_000;
/** Base delay used by the exponential backoff when reconnecting the WS. */
export const WS_RECONNECT_BASE_DELAY_MS = 1_000;
/** Cap on the reconnect delay so we always try again at least once a minute. */
export const WS_RECONNECT_MAX_DELAY_MS = 30_000;

// --- UI --------------------------------------------------------------------
/** Interval in ms after which a "typing" signal is treated as stale. */
export const TYPING_DEBOUNCE_MS = 1_500;
/** Toast auto-dismiss duration. */
export const TOAST_DURATION_MS = 2_800;
/** Viewport width at which the app switches from mobile to desktop layout. */
export const DESKTOP_MIN_WIDTH_PX = 900;

// --- Validation ------------------------------------------------------------
/** Length of a Xenon PIN. */
export const PIN_LENGTH = 8;
/** Characters allowed in a Xenon PIN (Crockford-ish: no 0/1/I/O). */
export const PIN_ALPHABET_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/;
