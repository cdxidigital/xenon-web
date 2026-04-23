import React, { useState } from "react";
import Dialog from "@/components/Dialog";
import { Avatar } from "@/components/Sidebar";
import { Copy, Check, LogOut, Shield } from "lucide-react";
import { toast } from "@/components/Toaster";

export default function ProfileDialog({ user, onClose, onLogout }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(user.pin);
    setCopied(true);
    toast("PIN copied");
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Dialog title="Your profile" onClose={onClose} testid="profile-dialog">
      <div className="flex flex-col items-center text-center pt-2">
        <Avatar name={user.username} color={user.avatar_color} size={72} />
        <div className="mt-3 text-lg font-semibold">{user.username}</div>
        <div className="text-xs text-zinc-500 tracking-wider uppercase">display name</div>

        <div className="w-full mt-5 p-4 bg-[#09090B] border border-white/5 rounded-xl">
          <div className="text-[10px] uppercase tracking-widest text-zinc-500 mb-2">Your PIN</div>
          <div className="x-pin text-2xl text-[#F5A524] mb-3" data-testid="profile-pin">
            {user.pin}
          </div>
          <button
            className="x-btn x-btn-secondary w-full"
            onClick={copy}
            data-testid="profile-copy-pin"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? "Copied" : "Copy PIN"}
          </button>
        </div>

        <div className="w-full mt-4 p-4 bg-[#09090B] border border-white/5 rounded-xl flex items-start gap-3 text-left">
          <Shield className="w-4 h-4 text-[#34D399] flex-shrink-0 mt-0.5" />
          <div className="text-[11px] leading-relaxed text-zinc-400">
            Messages are end-to-end encrypted with your private key, which never leaves this device.
          </div>
        </div>

        <button
          className="x-btn x-btn-secondary w-full mt-4 text-[#F87171] !border-[#F87171]/30 hover:!bg-[#F87171]/10"
          onClick={onLogout}
          data-testid="profile-logout-btn"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </div>
    </Dialog>
  );
}
