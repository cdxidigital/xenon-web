import React, { useEffect, useState } from "react";
import { TOAST_DURATION_MS } from "@/lib/constants";

// Queue early toasts fired before the Toaster component has mounted so we
// don't silently drop important messages (e.g. from auth bootstrap).
let pushToast = null;
const pendingQueue = [];

/**
 * Fire a toast. Safe to call at any time — if the Toaster is not yet mounted
 * the message is queued and flushed on mount.
 *
 * @param {string} msg
 * @param {"ok"|"error"|"warn"} [tone]
 */
export function toast(msg, tone = "ok") {
  const item = { msg, tone, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  if (pushToast) pushToast(item);
  else pendingQueue.push(item);
}

export default function Toaster() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    pushToast = (t) => {
      setItems((prev) => [...prev, t]);
      setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== t.id));
      }, TOAST_DURATION_MS);
    };
    // Flush anything that fired before we were ready.
    while (pendingQueue.length > 0) pushToast(pendingQueue.shift());
    return () => {
      pushToast = null;
    };
  }, []);

  return (
    <div
      className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 pointer-events-none"
      data-testid="toaster"
      role="status"
      aria-live="polite"
    >
      {items.map((t) => (
        <div
          key={t.id}
          className={`x-enter px-4 py-3 rounded-xl border text-sm font-medium shadow-lg pointer-events-auto ${
            t.tone === "error"
              ? "bg-[#1a0a0a] border-[#F87171] text-[#F87171]"
              : t.tone === "warn"
              ? "bg-[#1a1508] border-[#F5A524] text-[#F5A524]"
              : "bg-[#0f1a14] border-[#34D399] text-[#34D399]"
          }`}
          data-testid="toast"
        >
          {t.msg}
        </div>
      ))}
    </div>
  );
}
