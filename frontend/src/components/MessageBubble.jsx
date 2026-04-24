import React, { useEffect, useRef, useState } from "react";
import { api, BACKEND_URL, getToken } from "@/lib/api";
import { Avatar } from "@/components/Sidebar";
import { Check, CheckCheck, Download, File as FileIcon, Play, Pause, Timer, Image as ImageIcon } from "lucide-react";

function fmtTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}
function fmtBytes(n) {
  if (n == null) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function useAuthedBlobUrl(attId, mime) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!attId) return;
    let blobUrl = null;
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get(`/uploads/${attId}`, { responseType: "blob" });
        if (cancelled) return;
        const blob = new Blob([res.data], { type: mime || res.headers["content-type"] });
        blobUrl = URL.createObjectURL(blob);
        setUrl(blobUrl);
      } catch {
        /* noop */
      }
    })();
    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [attId, mime]);
  return url;
}

function DisappearingCountdown({ expiresAtISO }) {
  const [remaining, setRemaining] = useState(() => {
    if (!expiresAtISO) return 0;
    return Math.max(0, Math.floor((new Date(expiresAtISO).getTime() - Date.now()) / 1000));
  });
  useEffect(() => {
    if (!expiresAtISO) return;
    const id = setInterval(() => {
      const r = Math.max(0, Math.floor((new Date(expiresAtISO).getTime() - Date.now()) / 1000));
      setRemaining(r);
    }, 1000);
    return () => clearInterval(id);
  }, [expiresAtISO]);
  if (!expiresAtISO) return null;
  const label = remaining > 60 ? `${Math.ceil(remaining / 60)}m` : `${remaining}s`;
  return (
    <span className="ml-1 inline-flex items-center gap-1 text-[#F5A524]">
      <Timer className="w-3 h-3" />
      {label}
    </span>
  );
}

export default function MessageBubble({ msg, isMe, sender, showHeader, plaintext, members }) {
  const readByOthers = (msg.read_by || []).filter((id) => id !== msg.sender_id);
  const receipt = readByOthers.length > 0 ? "read" : "sent";
  return (
    <div
      className={`flex ${isMe ? "justify-end" : "justify-start"} x-enter`}
      data-testid={`msg-${msg.id}`}
    >
      <div className={`flex items-end gap-2 max-w-full ${isMe ? "flex-row-reverse" : "flex-row"}`}>
        {!isMe && (
          <div className="w-7 flex-shrink-0 self-end mb-1">
            {showHeader && <Avatar name={sender?.username} color={sender?.avatar_color} size={28} />}
          </div>
        )}
        <div>
          {showHeader && !isMe && (
            <div className="text-[11px] text-zinc-500 ml-1 mb-0.5 font-medium">
              {sender?.username}
            </div>
          )}
          <div className={`x-bubble ${isMe ? "x-bubble-me" : "x-bubble-them"}`}>
            <Content msg={msg} plaintext={plaintext} isMe={isMe} />
            <div
              className={`flex items-center gap-1.5 mt-1 text-[10px] ${
                isMe ? "text-black/55" : "text-zinc-500"
              } justify-end`}
            >
              <span className="font-mono tabular-nums">{fmtTime(msg.created_at)}</span>
              {isMe && (
                <span data-testid={`receipt-${msg.id}`} className={receipt === "read" ? "text-black/80" : ""}>
                  {receipt === "read" ? (
                    <CheckCheck className="w-[14px] h-[14px]" strokeWidth={2.75} />
                  ) : (
                    <Check className="w-[14px] h-[14px]" strokeWidth={2.75} />
                  )}
                </span>
              )}
              <DisappearingCountdown expiresAtISO={msg.expires_at} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Content({ msg, plaintext, isMe }) {
  if (msg.kind === "text") {
    return (
      <div className="whitespace-pre-wrap leading-snug" data-testid="msg-text">
        {plaintext === undefined ? <span className="opacity-50">Decrypting…</span> : plaintext || ""}
      </div>
    );
  }
  if (msg.kind === "image") {
    return <ImageAttachment msg={msg} caption={plaintext} isMe={isMe} />;
  }
  if (msg.kind === "file") {
    return <FileAttachment msg={msg} caption={plaintext} isMe={isMe} />;
  }
  if (msg.kind === "voice") {
    return <VoiceAttachment msg={msg} isMe={isMe} />;
  }
  return <span className="opacity-50">[unsupported]</span>;
}

function ImageAttachment({ msg, caption, isMe }) {
  const url = useAuthedBlobUrl(msg.attachment_id, "image/*");
  return (
    <div className="min-w-[220px]" data-testid="msg-image">
      <div className="rounded-xl overflow-hidden mb-1 bg-black/20">
        {url ? (
          <img
            src={url}
            alt={caption || "attachment"}
            className="w-full max-w-[320px] object-cover"
            style={{ maxHeight: 320 }}
          />
        ) : (
          <div className="w-[220px] h-[180px] flex items-center justify-center text-zinc-500">
            <ImageIcon className="w-5 h-5" />
          </div>
        )}
      </div>
      {caption && (
        <div className={`text-sm leading-snug ${isMe ? "text-black" : "text-white"}`}>{caption}</div>
      )}
    </div>
  );
}

function FileAttachment({ msg, caption, isMe }) {
  const url = useAuthedBlobUrl(msg.attachment_id, "application/octet-stream");
  const download = () => {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = caption || msg.attachment_name || "download";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  return (
    <button
      className={`flex items-center gap-3 min-w-[200px] max-w-[320px] ${
        isMe ? "text-black" : "text-white"
      }`}
      onClick={download}
      data-testid="msg-file"
    >
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
          isMe ? "bg-black/15" : "bg-white/10"
        }`}
      >
        <FileIcon className="w-5 h-5" />
      </div>
      <div className="text-left min-w-0 flex-1">
        <div className="text-sm font-medium truncate">{caption || msg.attachment_name || "file"}</div>
        <div className={`text-[11px] ${isMe ? "text-black/60" : "text-zinc-500"}`}>
          {fmtBytes(msg.attachment_size)}
        </div>
      </div>
      <Download className={`w-4 h-4 flex-shrink-0 ${isMe ? "opacity-70" : "opacity-70"}`} />
    </button>
  );
}

function VoiceAttachment({ msg, isMe }) {
  const url = useAuthedBlobUrl(msg.attachment_id, "audio/webm");
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0); // 0..1
  const [duration, setDuration] = useState((msg.duration_ms || 0) / 1000);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) {
      a.pause();
    } else {
      a.play().catch(() => {});
    }
  };

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onTime = () => {
      if (a.duration && Number.isFinite(a.duration)) {
        setPosition(a.currentTime / a.duration);
        setDuration(a.duration);
      }
    };
    const onEnd = () => {
      setPlaying(false);
      setPosition(0);
    };
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnd);
    return () => {
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnd);
    };
  }, [url]);

  // Generate a stable "pseudo-waveform" from the message id
  const bars = 28;
  const heights = React.useMemo(() => {
    const h = [];
    let seed = 0;
    for (let i = 0; i < (msg.id?.length || 10); i++) seed = (seed * 31 + msg.id.charCodeAt(i)) >>> 0;
    for (let i = 0; i < bars; i++) {
      seed = (1103515245 * seed + 12345) >>> 0;
      h.push(0.25 + ((seed % 1000) / 1000) * 0.75);
    }
    return h;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msg.id]);

  const fmtDur = () => {
    const s = Math.max(0, Math.round(duration || (msg.duration_ms || 0) / 1000));
    const mm = Math.floor(s / 60);
    const ss = s % 60;
    return `${mm}:${String(ss).padStart(2, "0")}`;
  };

  return (
    <div className={`flex items-center gap-3 min-w-[220px] ${isMe ? "text-black" : "text-white"}`} data-testid="msg-voice">
      <button
        onClick={toggle}
        className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
          isMe ? "bg-black text-[#F5A524]" : "bg-[#F5A524] text-black"
        }`}
        aria-label="play voice note"
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>
      <div className="x-waveform min-w-[140px]">
        {heights.map((h, i) => (
          <span
            key={i}
            className={i / bars < position ? "played" : ""}
            style={{ height: `${h * 100}%` }}
          />
        ))}
      </div>
      <span className={`font-mono text-[11px] ${isMe ? "text-black/70" : "text-zinc-500"} flex-shrink-0`}>
        {fmtDur()}
      </span>
      {url && <audio ref={audioRef} src={url} preload="metadata" />}
    </div>
  );
}
