import React, { useMemo, useState } from "react";
import Dialog from "@/components/Dialog";
import { Avatar } from "@/components/Sidebar";
import { Copy, Check, LogOut, Shield, QrCode, ArrowLeft, Share2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "@/components/Toaster";

export default function ProfileDialog({ user, onClose, onLogout }) {
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState("profile"); // 'profile' | 'qr'

  const shareUrl = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/?add=${encodeURIComponent(user.pin)}`;
  }, [user.pin]);

  const copy = async () => {
    await navigator.clipboard.writeText(user.pin);
    setCopied(true);
    toast("PIN copied");
    setTimeout(() => setCopied(false), 1500);
  };

  const shareLink = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: "Add me on Xenon",
          text: `My Xenon PIN is ${user.pin}`,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        toast("Link copied");
      }
    } catch {
      /* user cancelled */
    }
  };

  if (view === "qr") {
    return (
      <Dialog title="" onClose={onClose} testid="profile-qr">
        <button
          className="x-btn-ghost -mt-2 mb-2"
          onClick={() => setView("profile")}
          data-testid="qr-back-btn"
        >
          <ArrowLeft className="w-4 h-4 inline mr-1" /> Back
        </button>
        <div className="flex flex-col items-center text-center">
          <div className="text-[10px] uppercase tracking-widest text-zinc-500 mb-3">
            Scan with any phone camera
          </div>
          <div className="bg-white p-4 rounded-2xl" data-testid="profile-qr-code">
            <QRCodeSVG
              value={shareUrl}
              size={240}
              level="M"
              bgColor="#FFFFFF"
              fgColor="#09090B"
            />
          </div>
          <div className="x-pin text-2xl text-[#F5A524] mt-5">{user.pin}</div>
          <div className="text-[11px] text-zinc-500 mt-1">{user.username}</div>
          <button
            className="x-btn x-btn-secondary w-full mt-5"
            onClick={shareLink}
            data-testid="qr-share-btn"
          >
            <Share2 className="w-4 h-4" /> Share link
          </button>
          <p className="text-[11px] text-zinc-500 mt-3 leading-relaxed max-w-[260px]">
            Your friend opens the camera, points at the QR, taps the link — they land in
            Xenon with a message ready to send you.
          </p>
        </div>
      </Dialog>
    );
  }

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
          <div className="flex gap-2">
            <button
              className="x-btn x-btn-secondary flex-1"
              onClick={copy}
              data-testid="profile-copy-pin"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              className="x-btn x-btn-primary flex-1"
              onClick={() => setView("qr")}
              data-testid="profile-show-qr"
            >
              <QrCode className="w-4 h-4" />
              Show QR
            </button>
          </div>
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
