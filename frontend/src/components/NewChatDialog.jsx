import React, { useEffect, useState } from "react";
import Dialog from "@/components/Dialog";
import QRScanner from "@/components/QRScanner";
import { api, formatApiErrorDetail } from "@/lib/api";
import { extractPin } from "@/lib/pinFromUrl";
import { toast } from "@/components/Toaster";
import { Avatar } from "@/components/Sidebar";
import { MessageSquarePlus, UserPlus, QrCode } from "lucide-react";

export default function NewChatDialog({ user, onClose, onCreated }) {
  const [pin, setPin] = useState("");
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    api.get("/contacts").then((r) => setContacts(r.data)).catch(() => {});
  }, []);

  const startDM = async (targetPin) => {
    setLoading(true);
    try {
      const { data } = await api.post("/conversations/dm", { pin: targetPin });
      onCreated?.(data);
    } catch (e) {
      toast(formatApiErrorDetail(e.response?.data?.detail) || "Failed", "error");
    } finally {
      setLoading(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (pin.length !== 8) return;
    startDM(pin.toUpperCase());
  };

  const handleScan = (text) => {
    const found = extractPin(text);
    if (!found) {
      toast("Not a Xenon QR", "error");
      return;
    }
    setScanning(false);
    startDM(found);
  };

  if (scanning) {
    return (
      <Dialog title="Scan a Xenon QR" onClose={() => setScanning(false)} testid="new-chat-scan-dialog">
        <QRScanner onResult={handleScan} onCancel={() => setScanning(false)} />
      </Dialog>
    );
  }

  return (
    <Dialog title="Start a new chat" onClose={onClose} testid="new-chat-dialog">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5 block">
            By PIN
          </label>
          <div className="flex gap-2">
            <input
              className="x-input x-pin uppercase text-lg flex-1"
              value={pin}
              onChange={(e) =>
                setPin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))
              }
              placeholder="XXXXXXXX"
              maxLength={8}
              data-testid="new-chat-pin-input"
              autoFocus
            />
            <button
              className="x-btn x-btn-primary"
              disabled={pin.length !== 8 || loading}
              data-testid="new-chat-submit"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            className="mt-2 w-full x-btn x-btn-secondary"
            onClick={() => setScanning(true)}
            data-testid="new-chat-scan-btn"
          >
            <QrCode className="w-4 h-4" />
            Scan a QR instead
          </button>
        </div>
      </form>

      {contacts.length > 0 && (
        <>
          <div className="text-xs font-medium text-zinc-400 tracking-wider uppercase mt-5 mb-2">
            Your contacts
          </div>
          <div className="max-h-60 overflow-y-auto space-y-1 -mx-1">
            {contacts.map((c) => (
              <button
                key={c.id}
                className="w-full flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-white/5 text-left"
                onClick={() => startDM(c.pin)}
                disabled={loading}
                data-testid={`contact-row-${c.pin}`}
              >
                <Avatar name={c.username} color={c.avatar_color} size={36} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{c.username}</div>
                  <div className="x-pin text-[11px] text-[#F5A524]">{c.pin}</div>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {contacts.length === 0 && (
        <div className="mt-5 text-center text-xs text-zinc-500 p-4 border border-dashed border-white/10 rounded-xl">
          <UserPlus className="w-5 h-5 mx-auto mb-1.5 text-zinc-700" />
          You have no contacts yet. Add one with their PIN above.
        </div>
      )}
    </Dialog>
  );
}
