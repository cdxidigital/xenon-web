/**
 * Extract a Xenon PIN from any supported input format.
 * Supports:
 *   - https://<host>/?add=ABCD2345
 *   - https://<host>/?pin=ABCD2345
 *   - xenon://add/ABCD2345
 *   - xenon://pin/ABCD2345
 *   - Raw 8-char PINs (ABCD2345)
 */
const PIN_RX = /[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}/;

export function extractPin(raw) {
  if (!raw || typeof raw !== "string") return null;
  const text = raw.trim();

  // Try as a URL first
  try {
    const u = new URL(text);
    const qp =
      u.searchParams.get("add") ||
      u.searchParams.get("pin") ||
      u.searchParams.get("xenon_pin");
    if (qp) {
      const m = qp.toUpperCase().match(PIN_RX);
      if (m) return m[0];
    }
    // xenon://add/<pin> or xenon://pin/<pin>
    if (u.protocol === "xenon:") {
      const path = (u.pathname + u.hostname).replace(/\W/g, "").toUpperCase();
      const m = path.match(PIN_RX);
      if (m) return m[0];
    }
  } catch {
    /* not a URL */
  }

  // Fallback: find the first valid PIN-shaped substring anywhere in the text
  const m = text.toUpperCase().match(PIN_RX);
  return m ? m[0] : null;
}
