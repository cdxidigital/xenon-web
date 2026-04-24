import React, { useMemo, useRef, useState } from "react";
import Dialog from "@/components/Dialog";
import { Avatar } from "@/components/Sidebar";
import {
  Copy,
  Check,
  LogOut,
  Shield,
  QrCode,
  ArrowLeft,
  Share2,
  Download,
  KeyRound,
  Upload,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "@/components/Toaster";

export default function ProfileDialog({ user, onClose, onLogout }) {
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState("profile"); // 'profile' | 'qr' | 'backup'
  const qrRef = useRef(null);
  const importRef = useRef(null);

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

  const downloadQR = async () => {
    const svg = qrRef.current?.querySelector("svg");
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const svg64 = btoa(unescape(encodeURIComponent(xml)));
    const img = new Image();
    const size = 640;
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, 40, 40, size - 80, size - 80);
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 36px 'Azeret Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(user.pin, size / 2, size - 12);
      canvas.toBlob((blob) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `xenon-${user.pin}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 500);
        toast("QR saved");
      }, "image/png");
    };
    img.src = `data:image/svg+xml;base64,${svg64}`;
  };

  const exportKey = () => {
    try {
      const priv = localStorage.getItem(`xenon_priv_${user.id}`);
      const pub = localStorage.getItem(`xenon_pub_${user.id}`);
      if (!priv) {
        toast("No private key on this device", "error");
        return;
      }
      const bundle = {
        app: "xenon",
        kind: "keybackup",
        version: 1,
        user_id: user.id,
        username: user.username,
        pin: user.pin,
        public_key: pub,
        private_key: priv,
        exported_at: new Date().toISOString(),
      };
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `xenon-keybackup-${user.pin}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 500);
      toast("Key backup downloaded");
    } catch {
      toast("Export failed", "error");
    }
  };

  const importKey = async (file) => {
    try {
      const text = await file.text();
      const b = JSON.parse(text);
      if (b.app !== "xenon" || b.kind !== "keybackup" || !b.private_key) {
        toast("Not a Xenon key backup", "error");
        return;
      }
      if (b.pin !== user.pin) {
        toast(`Backup is for PIN ${b.pin}, you are ${user.pin}`, "error");
        return;
      }
      localStorage.setItem(`xenon_priv_${user.id}`, b.private_key);
      if (b.public_key) localStorage.setItem(`xenon_pub_${user.id}`, b.public_key);
      toast("Key restored — reload to decrypt old messages");
    } catch {
      toast("Import failed", "error");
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
          <div className="bg-white p-4 rounded-2xl" ref={qrRef} data-testid="profile-qr-code">
            <QRCodeSVG
              value={shareUrl}
              size={240}
              level="H"
              bgColor="#FFFFFF"
              fgColor="#09090B"
            />
          </div>
          <div className="x-pin text-2xl text-[#F5A524] mt-5">{user.pin}</div>
          <div className="text-[11px] text-zinc-500 mt-1">{user.username}</div>
          <div className="w-full flex gap-2 mt-5">
            <button
              className="x-btn x-btn-secondary flex-1"
              onClick={shareLink}
              data-testid="qr-share-btn"
            >
              <Share2 className="w-4 h-4" /> Share
            </button>
            <button
              className="x-btn x-btn-secondary flex-1"
              onClick={downloadQR}
              data-testid="qr-download-btn"
            >
              <Download className="w-4 h-4" /> PNG
            </button>
          </div>
          <p className="text-[11px] text-zinc-500 mt-3 leading-relaxed max-w-[260px]">
            Your friend opens Xenon → Add contact → Scan, or uses their phone camera on this code.
          </p>
        </div>
      </Dialog>
    );
  }

  if (view === "backup") {
    return (
      <Dialog title="" onClose={onClose} testid="profile-backup">
        <button
          className="x-btn-ghost -mt-2 mb-2"
          onClick={() => setView("profile")}
          data-testid="backup-back-btn"
        >
          <ArrowLeft className="w-4 h-4 inline mr-1" /> Back
        </button>
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-xl bg-[#F5A524]/10 border border-[#F5A524]/30 flex items-center justify-center mb-3">
            <KeyRound className="w-6 h-6 text-[#F5A524]" />
          </div>
          <h3 className="text-lg font-semibold tracking-tight">Account key backup</h3>
          <p className="text-xs text-zinc-500 max-w-[300px] mt-2 leading-relaxed">
            Your private key lives only on this device. Export it to a file you keep safe
            (password manager, cloud vault) so you can restore access on another device. Never share this file.
          </p>

          <div className="w-full mt-5 space-y-2">
            <button
              className="x-btn x-btn-primary w-full"
              onClick={exportKey}
              data-testid="backup-export-btn"
            >
              <Download className="w-4 h-4" />
              Export key backup
            </button>
            <button
              className="x-btn x-btn-secondary w-full"
              onClick={() => importRef.current?.click()}
              data-testid="backup-import-btn"
            >
              <Upload className="w-4 h-4" />
              Import key backup
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) importKey(f);
              }}
            />
          </div>

          <div className="text-[10px] text-[#F87171] mt-4 leading-relaxed max-w-[280px]">
            ⚠ Anyone with this file can read your messages. Store it like a password.
          </div>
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

        <button
          className="x-btn x-btn-secondary w-full mt-3"
          onClick={() => setView("backup")}
          data-testid="profile-backup-btn"
        >
          <KeyRound className="w-4 h-4" />
          Account key backup
        </button>

        <div className="w-full mt-3 p-4 bg-[#09090B] border border-white/5 rounded-xl flex items-start gap-3 text-left">
          <Shield className="w-4 h-4 text-[#34D399] flex-shrink-0 mt-0.5" />
          <div className="text-[11px] leading-relaxed text-zinc-400">
            Messages are end-to-end encrypted with your private key, which never leaves this device.
          </div>
        </div>

        <button
          className="x-btn x-btn-secondary w-full mt-3 text-[#F87171] !border-[#F87171]/30 hover:!bg-[#F87171]/10"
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
