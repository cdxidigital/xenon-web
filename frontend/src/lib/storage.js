/**
 * Safe wrappers around `localStorage`.
 *
 * `localStorage` can throw in several real-world situations:
 *  - Safari private browsing (historically)
 *  - Disabled cookies / third-party storage
 *  - Storage quota exceeded
 *  - Non-browser contexts (SSR, tests)
 *
 * Using these helpers guarantees the app never crashes because of storage.
 */

import { logger } from "@/lib/logger";

function canUseStorage() {
  try {
    return typeof window !== "undefined" && !!window.localStorage;
  } catch {
    return false;
  }
}

/** Get a raw string value. Returns `null` when missing or storage is unavailable. */
export function safeGet(key) {
  if (!canUseStorage()) return null;
  try {
    return window.localStorage.getItem(key);
  } catch (err) {
    logger.warn("storage", `failed to read ${key}`, err);
    return null;
  }
}

/** Set a raw string value. Returns `true` on success. */
export function safeSet(key, value) {
  if (!canUseStorage()) return false;
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch (err) {
    logger.warn("storage", `failed to write ${key}`, err);
    return false;
  }
}

/** Remove a key. Never throws. */
export function safeRemove(key) {
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(key);
  } catch (err) {
    logger.warn("storage", `failed to remove ${key}`, err);
  }
}

/** Read and parse a JSON value. Returns `fallback` on any failure. */
export function safeGetJSON(key, fallback = null) {
  const raw = safeGet(key);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw);
  } catch (err) {
    logger.warn("storage", `failed to parse JSON for ${key}`, err);
    return fallback;
  }
}

/** Stringify and persist a JSON value. Returns `true` on success. */
export function safeSetJSON(key, value) {
  try {
    return safeSet(key, JSON.stringify(value));
  } catch (err) {
    logger.warn("storage", `failed to stringify ${key}`, err);
    return false;
  }
}
