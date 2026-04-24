import React, { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ScanLine } from "lucide-react";
import { toast } from "@/components/Toaster";

/**
 * Thin wrapper around html5-qrcode that gives us a viewfinder UI + graceful permission handling.
 */
export default function QRScanner({ onResult, onCancel }) {
  const containerRef = useRef(null);
  const scannerRef = useRef(null);
  const [state, setState] = useState("loading"); // loading | ready | denied | failed
  const firedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        const elId = "x-qr-reader";
        const el = containerRef.current?.querySelector(`#${elId}`);
        if (!el) return;
        const scanner = new Html5Qrcode(elId, { verbose: false });
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1.0 },
          (text) => {
            if (firedRef.current) return;
            firedRef.current = true;
            onResult?.(text);
          },
          () => {
            /* no-op scan failure (not a QR frame) */
          }
        );
        if (!cancelled) setState("ready");
      } catch (e) {
        console.warn("QR scanner failed:", e);
        const name = (e?.name || "").toLowerCase();
        if (name.includes("notallowed") || name.includes("permission")) {
          setState("denied");
        } else if (name.includes("notfound") || name.includes("overconstrained")) {
          setState("failed");
        } else {
          setState("failed");
        }
      }
    })();
    return () => {
      cancelled = true;
      const s = scannerRef.current;
      if (s) {
        s.stop().catch(() => {}).finally(() => s.clear().catch(() => {}));
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col items-center" data-testid="qr-scanner">
      <div
        ref={containerRef}
        className="relative w-full aspect-square max-w-[280px] mx-auto rounded-2xl overflow-hidden bg-black border border-white/10"
      >
        <div id="x-qr-reader" className="w-full h-full" />
        {state !== "ready" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 bg-[#09090B]/90">
            {state === "loading" && (
              <>
                <Camera className="w-8 h-8 text-zinc-500 mb-2 animate-pulse" />
                <div className="text-xs text-zinc-500">Starting camera…</div>
              </>
            )}
            {state === "denied" && (
              <>
                <CameraOff className="w-8 h-8 text-[#F87171] mb-2" />
                <div className="text-sm font-medium text-white">Camera access denied</div>
                <div className="text-xs text-zinc-500 mt-1 max-w-[200px]">
                  Enable camera permission in your browser settings and reload.
                </div>
              </>
            )}
            {state === "failed" && (
              <>
                <CameraOff className="w-8 h-8 text-zinc-500 mb-2" />
                <div className="text-sm font-medium text-white">No camera available</div>
                <div className="text-xs text-zinc-500 mt-1 max-w-[200px]">
                  Paste the PIN manually instead.
                </div>
              </>
            )}
          </div>
        )}
        {state === "ready" && (
          <>
            <div className="absolute inset-6 border-2 border-[#F5A524] rounded-xl pointer-events-none" />
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 text-[10px] font-mono tracking-widest uppercase text-[#F5A524] bg-black/60 px-2 py-1 rounded">
              <ScanLine className="w-3 h-3" />
              Aim at QR
            </div>
          </>
        )}
      </div>
      <button
        className="x-btn x-btn-ghost mt-4"
        onClick={onCancel}
        data-testid="qr-scanner-cancel"
        type="button"
      >
        Cancel
      </button>
    </div>
  );
}
