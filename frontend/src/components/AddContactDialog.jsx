import React, { useState } from "react";
import Dialog from "@/components/Dialog";
import QRScanner from "@/components/QRScanner";
import { api, formatApiErrorDetail } from "@/lib/api";
import { extractPin } from "@/lib/pinFromUrl";
import { toast } from "@/components/Toaster";
import { UserPlus, QrCode, Keyboard } from "lucide-react";

export default function AddContactDialog({ onClose, onDone }) {
  const [mode, setMode] = useState("pin"); // pin | scan
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (rawPin) => {
    const clean = (rawPin || "").toUpperCase().trim();
    if (clean.length !== 8) {
      toast("Invalid PIN", "error");
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post("/contacts/add", { pin: clean });
      toast(`Added ${data.username}`);
      onDone?.();
    } catch (e2) {
      toast(formatApiErrorDetail(e2.response?.data?.detail) || "Failed", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleScan = (text) => {
    const found = extractPin(text);
    if (!found) {
      toast("Not a Xenon QR", "error");
      return;
    }
    setMode("pin");
    setPin(found);
    submit(found);
  };

  return (
    <Dialog title="Add contact" onClose={onClose} testid="add-contact-dialog">
      <div className="flex gap-1 p-1 bg-[#09090B] border border-white/5 rounded-xl mb-4">
        <button
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-colors ${
            mode === "pin" ? "bg-[#18181B] text-white" : "text-zinc-500 hover:text-white"
          }`}
          onClick={() => setMode("pin")}
          data-testid="mode-pin"
          type="button"
        >
          <Keyboard className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
          Enter PIN
        </button>
        <button
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-colors ${
            mode === "scan" ? "bg-[#18181B] text-white" : "text-zinc-500 hover:text-white"
          }`}
          onClick={() => setMode("scan")}
          data-testid="mode-scan"
          type="button"
        >
          <QrCode className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
          Scan QR
        </button>
      </div>

      {mode === "pin" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(pin);
          }}
          className="space-y-4"
        >
          <div>
            <label className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5 block">
              Friend&apos;s PIN
            </label>
            <input
              className="x-input x-pin uppercase text-lg"
              value={pin}
              onChange={(e) =>
                setPin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))
              }
              placeholder="XXXXXXXX"
              maxLength={8}
              data-testid="add-contact-pin-input"
              autoFocus
            />
            <p className="text-[11px] text-zinc-500 mt-2 leading-relaxed">
              Ask your friend for their PIN. Adding is mutual — they&apos;ll see you too.
            </p>
          </div>
          <button
            className="x-btn x-btn-primary w-full"
            disabled={pin.length !== 8 || loading}
            data-testid="add-contact-submit"
          >
            <UserPlus className="w-4 h-4" />
            {loading ? "Adding…" : "Add contact"}
          </button>
        </form>
      )}

      {mode === "scan" && (
        <div>
          <QRScanner onResult={handleScan} onCancel={() => setMode("pin")} />
          <p className="text-[11px] text-zinc-500 mt-3 leading-relaxed text-center">
            Point at your friend&apos;s Xenon QR from their profile. The DM opens automatically.
          </p>
        </div>
      )}
    </Dialog>
  );
}
