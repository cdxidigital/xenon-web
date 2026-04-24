const PIN_RX = /[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}/;

export function extractPin(raw) {
  if (!raw || typeof raw !== "string") return null;
  const text = raw.trim();
  // Try as a URL
  const parseURL = (s) => {
    try {
      return new URL(s);
    } catch {
      return null;
    }
  };
  const u = parseURL(text);
  if (u) {
    const qp =
      u.searchParams.get("add") ||
      u.searchParams.get("pin") ||
      u.searchParams.get("xenon_pin");
    if (qp) {
      const m = qp.toUpperCase().match(PIN_RX);
      if (m) return m[0];
    }
    if (u.protocol === "xenon:") {
      const path = (u.pathname + u.hostname).replace(/\W/g, "").toUpperCase();
      const m = path.match(PIN_RX);
      if (m) return m[0];
    }
  }
  const m = text.toUpperCase().match(PIN_RX);
  return m ? m[0] : null;
}

export function avatarColor(seed) {
  const palette = ["#F5A524", "#F87171", "#60A5FA", "#34D399", "#A78BFA", "#F472B6", "#FBBF24", "#22D3EE"];
  let h = 0;
  const s = seed || "?";
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

export function fmtTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "2-digit", month: "short" });
}
