/**
 * Centralized logger for the Xenon frontend.
 *
 * Goals:
 *  - Replace silent `catch { /* noop *\/ }` blocks with a consistent API that is
 *    easy to grep for and easy to redirect to a remote sink later (Sentry, etc).
 *  - Keep log volume quiet in production while preserving full detail in dev.
 *  - Never log values that look like secrets (tokens, private keys, raw keys).
 *
 * All methods are safe to call with any argument shape — they will never throw.
 */

const IS_DEV =
  typeof process !== "undefined" && process.env && process.env.NODE_ENV !== "production";

const SECRET_KEY_PATTERN = /(token|authorization|private[_-]?key|priv[_-]?key|password|secret)/i;

/**
 * Best-effort redaction of sensitive fields in arbitrary data before logging.
 * Only shallow-scans plain objects — good enough for typical error payloads.
 */
function redact(value) {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(redact);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEY_PATTERN.test(k)) {
      out[k] = "[redacted]";
    } else if (v && typeof v === "object") {
      out[k] = redact(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function safeArgs(args) {
  try {
    return args.map(redact);
  } catch {
    return args;
  }
}

/**
 * @param {'error'|'warn'|'info'|'debug'} level
 * @param {string} scope  Short tag e.g. "ws", "crypto", "api"
 * @param {string} message
 * @param {...unknown} details
 */
function log(level, scope, message, ...details) {
  // Always allow errors through, throttle lower levels in production.
  if (!IS_DEV && (level === "debug" || level === "info")) return;
  const prefix = `[xenon:${scope}]`;
  const fn =
    level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  try {
    fn(prefix, message, ...safeArgs(details));
  } catch {
    /* logging must never throw */
  }
}

export const logger = {
  error: (scope, message, ...details) => log("error", scope, message, ...details),
  warn: (scope, message, ...details) => log("warn", scope, message, ...details),
  info: (scope, message, ...details) => log("info", scope, message, ...details),
  debug: (scope, message, ...details) => log("debug", scope, message, ...details),
};

export default logger;
