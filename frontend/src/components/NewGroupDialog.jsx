import React, { useEffect, useState } from "react";
import Dialog from "@/components/Dialog";
import { api, formatApiErrorDetail } from "@/lib/api";
import { toast } from "@/components/Toaster";
import { Avatar } from "@/components/Sidebar";
import { Users, Plus, Check } from "lucide-react";

export default function NewGroupDialog({ user, onClose, onCreated }) {
  const [name, setName] = useState("");
  const [contacts, setContacts] = useState([]);
  const [selected, setSelected] = useState(new Set()); // pins
  const [extraPin, setExtraPin] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get("/contacts").then((r) => setContacts(r.data)).catch(() => {});
  }, []);

  const toggle = (pin) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(pin)) next.delete(pin);
      else next.add(pin);
      return next;
    });
  };

  const addExtra = () => {
    if (extraPin.length !== 8) return;
    setSelected((prev) => new Set([...prev, extraPin.toUpperCase()]));
    setExtraPin("");
  };

  const create = async () => {
    if (!name.trim()) return toast("Group needs a name", "error");
    if (selected.size === 0) return toast("Pick at least one member", "error");
    setLoading(true);
    try {
      const { data } = await api.post("/conversations/group", {
        name: name.trim(),
        member_pins: Array.from(selected),
      });
      onCreated?.(data);
    } catch (e) {
      toast(formatApiErrorDetail(e.response?.data?.detail) || "Failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog title="Create a group" onClose={onClose} testid="new-group-dialog">
      <div className="space-y-4">
        <div>
          <label className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5 block">
            Group name
          </label>
          <input
            className="x-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. The Encryption Club"
            maxLength={60}
            data-testid="group-name-input"
            autoFocus
          />
        </div>

        <div>
          <label className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5 block">
            Add by PIN
          </label>
          <div className="flex gap-2">
            <input
              className="x-input x-pin uppercase text-sm flex-1"
              value={extraPin}
              onChange={(e) =>
                setExtraPin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))
              }
              placeholder="XXXXXXXX"
              maxLength={8}
              data-testid="group-extra-pin"
            />
            <button
              className="x-btn x-btn-secondary"
              onClick={addExtra}
              disabled={extraPin.length !== 8}
              data-testid="group-add-pin"
              type="button"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {contacts.length > 0 && (
          <div>
            <div className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5">
              Pick from contacts
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1">
              {contacts.map((c) => {
                const isOn = selected.has(c.pin);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`w-full flex items-center gap-3 px-2 py-2 rounded-xl text-left transition-colors ${
                      isOn ? "bg-[#F5A524]/10" : "hover:bg-white/5"
                    }`}
                    onClick={() => toggle(c.pin)}
                    data-testid={`group-pick-${c.pin}`}
                  >
                    <Avatar name={c.username} color={c.avatar_color} size={32} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{c.username}</div>
                      <div className="x-pin text-[11px] text-[#F5A524]">{c.pin}</div>
                    </div>
                    {isOn && <Check className="w-4 h-4 text-[#F5A524]" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {selected.size > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Array.from(selected).map((p) => (
              <span
                key={p}
                className="x-pin text-[11px] bg-[#F5A524]/10 text-[#F5A524] border border-[#F5A524]/30 px-2 py-1 rounded"
              >
                {p}
              </span>
            ))}
          </div>
        )}

        <button
          className="x-btn x-btn-primary w-full"
          onClick={create}
          disabled={loading || !name || selected.size === 0}
          data-testid="group-create-submit"
        >
          <Users className="w-4 h-4" />
          {loading ? "Creating…" : `Create group with ${selected.size} member(s)`}
        </button>
      </div>
    </Dialog>
  );
}
