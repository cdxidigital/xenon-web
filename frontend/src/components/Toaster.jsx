import React, { useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle, AlertCircle } from "lucide-react";

let pushToast;

export function toast(msg, tone = "ok") {
  if (pushToast) pushToast({ msg, tone, id: Date.now() + Math.random() });
}

const TONE_CONFIG = {
  ok: {
    bg: "bg-[#0f1a14]",
    border: "border-[#34D399]/40",
    text: "text-[#34D399]",
    Icon: CheckCircle2,
  },
  warn: {
    bg: "bg-[#1a1508]",
    border: "border-[#F5A524]/40",
    text: "text-[#F5A524]",
    Icon: AlertTriangle,
  },
  error: {
    bg: "bg-[#1a0a0a]",
    border: "border-[#F87171]/40",
    text: "text-[#F87171]",
    Icon: AlertCircle,
  },
};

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
    <div
      className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 pointer-events-none"
      data-testid="toaster"
      aria-live="polite"
      role="status"
    >
      {items.map((t) => {
        const cfg = TONE_CONFIG[t.tone] || TONE_CONFIG.ok;
        const Icon = cfg.Icon;
        return (
          <div
            key={t.id}
            className={`x-enter flex items-center gap-2.5 pl-3 pr-4 py-2.5 rounded-xl border text-sm font-medium shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)] pointer-events-auto backdrop-blur ${cfg.bg} ${cfg.border} ${cfg.text}`}
            data-testid="toast"
          >
            <Icon className="w-4 h-4 flex-shrink-0" strokeWidth={2.25} />
            <span className="max-w-[320px] leading-snug">{t.msg}</span>
          </div>
        );
      })}
    </div>
  );
}
