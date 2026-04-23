import React, { useState } from "react";
import Dialog from "@/components/Dialog";
import { api, formatApiErrorDetail } from "@/lib/api";
import { toast } from "@/components/Toaster";
import { UserPlus } from "lucide-react";

export default function AddContactDialog({ onClose, onDone }) {
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post("/contacts/add", { pin: pin.toUpperCase().trim() });
      toast(`Added ${data.username}`);
      onDone?.();
    } catch (e2) {
      toast(formatApiErrorDetail(e2.response?.data?.detail) || "Failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog title="Add contact by PIN" onClose={onClose} testid="add-contact-dialog">
      <form onSubmit={submit} className="space-y-4">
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
    </Dialog>
  );
}
