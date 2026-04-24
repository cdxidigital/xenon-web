import React, { useEffect, useState } from "react";
import Dialog from "@/components/Dialog";
import { QRCodeSVG } from "qrcode.react";
import { conversationSafetyNumber } from "@/lib/crypto";
import { ShieldCheck, Copy, Check } from "lucide-react";
import { toast } from "@/components/Toaster";

export default function SafetyNumberDialog({ me, peer, onClose }) {
  const [number, setNumber] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const n = await conversationSafetyNumber(me.public_key, peer.public_key);
        if (!cancelled) setNumber(n);
      } catch {
        if (!cancelled) setNumber("-----  -----  -----  -----  -----  -----");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [me.public_key, peer.public_key]);

  const copy = async () => {
    if (!number) return;
    await navigator.clipboard.writeText(number);
    setCopied(true);
    toast("Copied");
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Dialog title="" onClose={onClose} testid="safety-number-dialog">
      <div className="flex flex-col items-center text-center">
        <div className="w-12 h-12 rounded-xl bg-[#34D399]/10 border border-[#34D399]/30 flex items-center justify-center mb-3">
          <ShieldCheck className="w-6 h-6 text-[#34D399]" />
        </div>
        <h3 className="text-lg font-semibold tracking-tight">Safety number</h3>
        <p className="text-xs text-zinc-500 max-w-[280px] mt-1 leading-relaxed">
          Verify your conversation with <span className="text-white">{peer.username}</span> is end-to-end encrypted
          and not tampered with. Compare both codes in person or via another trusted channel — they must match.
        </p>

        {number ? (
          <div className="bg-white p-3 rounded-xl mt-4" data-testid="safety-qr">
            <QRCodeSVG
              value={`xenon-safety:${number.replace(/\s/g, "")}`}
              size={160}
              level="H"
              fgColor="#09090B"
              bgColor="#FFFFFF"
            />
          </div>
        ) : (
          <div className="mt-4 h-[160px] w-[160px] rounded-xl x-shimmer" />
        )}

        <div
          className="mt-5 grid grid-cols-3 gap-x-4 gap-y-1 font-mono text-lg tracking-widest text-white"
          data-testid="safety-number-digits"
        >
          {(number || "00000 00000 00000 00000 00000 00000 00000 00000 00000 00000 00000 00000")
            .split(" ")
            .map((g, i) => (
              <span key={i}>{g}</span>
            ))}
        </div>

        <button className="x-btn x-btn-secondary mt-5" onClick={copy} data-testid="safety-copy-btn">
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copied ? "Copied" : "Copy number"}
        </button>
        <p className="text-[10px] text-zinc-600 mt-3 font-mono uppercase tracking-widest">
          derived from SHA-256(your key + peer key)
        </p>
      </div>
    </Dialog>
  );
}
