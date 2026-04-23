import React, { useEffect, useState } from "react";

let pushToast;

export function toast(msg, tone = "ok") {
  if (pushToast) pushToast({ msg, tone, id: Date.now() + Math.random() });
}

export default function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    pushToast = (t) => {
      setItems((prev) => [...prev, t]);
      setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== t.id));
      }, 2800);
    };
    return () => {
      pushToast = null;
    };
  }, []);

  return (
    <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 pointer-events-none" data-testid="toaster">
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
