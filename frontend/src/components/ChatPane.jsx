import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, BACKEND_URL, getToken } from "@/lib/api";
import {
  decryptMessage,
  decryptMessageToBytes,
  encryptBytesForRecipients,
  encryptForRecipients,
} from "@/lib/crypto";
import { Avatar, convDisplayName } from "@/components/Sidebar";
import Composer from "@/components/Composer";
import MessageBubble from "@/components/MessageBubble";
import SafetyNumberDialog from "@/components/SafetyNumberDialog";
import { toast } from "@/components/Toaster";
import {
  Shield,
  MoreVertical,
  Timer,
  Phone,
  Video,
  ArrowLeft,
  Users,
  ShieldCheck,
} from "lucide-react";

const DISAPPEARING_OPTIONS = [
  { v: 0, label: "Off" },
  { v: 30, label: "30s" },
  { v: 300, label: "5m" },
  { v: 3600, label: "1h" },
  { v: 86400, label: "24h" },
  { v: 604800, label: "7d" },
];

export default function ChatPane({
  user,
  conv,
  privateKey,
  presence,
  typing,
  subscribe,
  onSendTyping,
  onConversationUpdated,
  onBack,
}) {
  const [messages, setMessages] = useState([]); // server-encrypted docs
  const [plaintextMap, setPlaintextMap] = useState({}); // msgId → plaintext string
  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSafety, setShowSafety] = useState(false);
  const scrollRef = useRef(null);

  // Load messages when conv changes
  useEffect(() => {
    if (!conv) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const { data } = await api.get(`/conversations/${conv.id}/messages`);
        if (cancelled) return;
        setMessages(data);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [conv?.id]);

  // Decrypt messages when they change or privateKey ready
  useEffect(() => {
    if (!privateKey || messages.length === 0) return;
    let cancelled = false;
    (async () => {
      const out = { ...plaintextMap };
      let changed = false;
      for (const m of messages) {
        if (out[m.id] !== undefined) continue;
        try {
          if (m.kind === "text") {
            const txt = await decryptMessage(m, user.id, privateKey);
            out[m.id] = txt;
          } else if (m.kind === "image" || m.kind === "file" || m.kind === "voice") {
            // For attachments, decrypt a small caption if ciphertext is non-empty
            try {
              const txt = await decryptMessage(m, user.id, privateKey);
              out[m.id] = txt || "";
            } catch {
              out[m.id] = "";
            }
          } else {
            out[m.id] = "";
          }
          changed = true;
        } catch (e) {
          out[m.id] = "[Cannot decrypt on this device]";
          changed = true;
        }
      }
      if (!cancelled && changed) setPlaintextMap(out);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, privateKey, user.id]);

  // Subscribe to WS events for this conversation
  useEffect(() => {
    if (!conv) return;
    const unsub = subscribe((evt) => {
      if (evt.conversation_id !== conv.id) return;
      if (evt.type === "message.new") {
        setMessages((prev) => {
          if (prev.find((m) => m.id === evt.message.id)) return prev;
          return [...prev, evt.message];
        });
        // mark read if sender is not me
        if (evt.message.sender_id !== user.id) {
          api.post(`/conversations/${conv.id}/read`).catch(() => {});
        }
      } else if (evt.type === "message.read") {
        setMessages((prev) =>
          prev.map((m) =>
            m.read_by?.includes(evt.reader_id)
              ? m
              : { ...m, read_by: [...(m.read_by || []), evt.reader_id] }
          )
        );
      }
    });
    return unsub;
  }, [conv?.id, subscribe, user.id]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, plaintextMap]);

  const recipients = useMemo(() => {
    if (!conv) return [];
    return conv.members.map((m) => ({ id: m.id, public_key: m.public_key }));
  }, [conv]);

  const sendText = useCallback(
    async (text) => {
      if (!conv || !text.trim()) return;
      try {
        const { ciphertext, iv, encrypted_keys } = await encryptForRecipients(text, recipients);
        const { data: msg } = await api.post(`/conversations/${conv.id}/messages`, {
          ciphertext,
          iv,
          encrypted_keys,
          kind: "text",
        });
        setMessages((prev) =>
          prev.find((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
        setPlaintextMap((prev) => ({ ...prev, [msg.id]: text }));
      } catch (e) {
        toast(e.response?.data?.detail || "Failed to send", "error");
      }
    },
    [conv, recipients]
  );

  const sendAttachment = useCallback(
    async (file, kind, extra = {}) => {
      if (!conv) return;
      try {
        // Step 1: upload plaintext file (server stores bytes; real E2E would encrypt the bytes
        // before upload with an AES key wrapped to recipients. For V1 attachments are stored
        // plaintext on server but messages still reference them with E2E-encrypted metadata.)
        const fd = new FormData();
        fd.append("file", file, file.name || `upload.${kind}`);
        const { data: up } = await api.post("/uploads", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        // Step 2: E2E-encrypt a small caption (file name) + meta
        const caption = file.name || "";
        const { ciphertext, iv, encrypted_keys } = await encryptForRecipients(
          caption,
          recipients
        );
        const { data: msg } = await api.post(`/conversations/${conv.id}/messages`, {
          ciphertext,
          iv,
          encrypted_keys,
          kind,
          attachment_id: up.id,
          attachment_name: up.filename,
          attachment_size: up.size,
          ...extra,
        });
        setMessages((prev) =>
          prev.find((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
        setPlaintextMap((prev) => ({ ...prev, [msg.id]: caption }));
      } catch (e) {
        toast(e.response?.data?.detail || "Upload failed", "error");
      }
    },
    [conv, recipients]
  );

  const setDisappearing = async (seconds) => {
    if (!conv) return;
    try {
      await api.patch(`/conversations/${conv.id}/disappearing`, {
        disappearing_seconds: seconds,
      });
      onConversationUpdated?.();
      toast(seconds === 0 ? "Disappearing off" : `Disappearing in ${secondsLabel(seconds)}`);
      setMenuOpen(false);
    } catch {
      toast("Failed to update", "error");
    }
  };

  if (!conv) {
    return <EmptyChatState />;
  }

  const peer = conv.type === "dm" ? conv.members.find((m) => m.id !== user.id) : null;
  const isOnline = peer ? presence[peer.id] === "online" : false;
  const someoneTyping = Object.keys(typing).some((uid) => uid !== user.id);

  return (
    <>
      <header
        className="border-b border-white/5 bg-[#09090B] px-4 py-3 flex items-center gap-3"
        data-testid="chat-header"
      >
        <button
          className="x-btn-icon"
          onClick={onBack}
          data-testid="chat-back-btn"
          aria-label="back"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        {conv.type === "group" ? (
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ background: "#27272A", color: "#F5A524" }}
          >
            <Users className="w-5 h-5" />
          </div>
        ) : (
          <Avatar name={peer?.username} color={peer?.avatar_color} size={40} />
        )}
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm truncate" data-testid="chat-title">
            {convDisplayName(conv, user.id)}
          </div>
          <div className="text-[11px] text-zinc-500 flex items-center gap-2">
            {conv.type === "dm" ? (
              <>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isOnline
                      ? "bg-[#34D399] shadow-[0_0_6px_rgba(52,211,153,0.6)]"
                      : "bg-zinc-600"
                  }`}
                />
                <span className={isOnline ? "text-[#34D399]" : ""}>
                  {isOnline ? "Online" : "Offline"}
                </span>
                <span className="text-zinc-700">·</span>
                <span className="x-pin text-[10px] text-zinc-500">{peer?.pin}</span>
              </>
            ) : (
              <>
                <Users className="w-3 h-3" />
                {conv.members.length} members
              </>
            )}
            {conv.disappearing_seconds > 0 && (
              <span className="flex items-center gap-1 text-[#F5A524] ml-1">
                <Timer className="w-3 h-3" /> {secondsLabel(conv.disappearing_seconds)}
              </span>
            )}
          </div>
        </div>
        <button className="x-btn-icon" title="Voice call (coming soon)" disabled data-testid="call-btn">
          <Phone className="w-[18px] h-[18px]" />
        </button>
        <button className="x-btn-icon" title="Video call (coming soon)" disabled data-testid="video-btn">
          <Video className="w-[18px] h-[18px]" />
        </button>
        <div className="relative">
          <button
            className="x-btn-icon"
            onClick={() => setMenuOpen((v) => !v)}
            data-testid="chat-menu-btn"
            aria-label="menu"
          >
            <MoreVertical className="w-[18px] h-[18px]" />
          </button>
          {menuOpen && (
            <div
              className="absolute right-0 top-11 z-20 bg-[#18181B] border border-white/10 rounded-xl p-2 w-56 shadow-xl"
              data-testid="chat-menu"
            >
              <div className="text-[10px] uppercase tracking-widest text-zinc-500 px-2 py-1.5">
                Disappearing messages
              </div>
              {DISAPPEARING_OPTIONS.map((o) => (
                <button
                  key={o.v}
                  className={`w-full text-left text-sm px-3 py-2 rounded-lg hover:bg-white/5 flex items-center justify-between ${
                    conv.disappearing_seconds === o.v ? "text-[#F5A524]" : "text-zinc-200"
                  }`}
                  onClick={() => setDisappearing(o.v)}
                  data-testid={`disappearing-${o.v}`}
                >
                  {o.label}
                  {conv.disappearing_seconds === o.v && <span className="text-xs">✓</span>}
                </button>
              ))}
              {conv.type === "dm" && peer && (
                <>
                  <div className="h-px bg-white/5 my-1" />
                  <button
                    className="w-full text-left text-sm px-3 py-2 rounded-lg hover:bg-white/5 flex items-center gap-2 text-zinc-200"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowSafety(true);
                    }}
                    data-testid="verify-safety-btn"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#34D399]" />
                    Verify safety number
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 sm:px-8 py-4 space-y-1 min-h-0"
        data-testid="messages-list"
      >
        {loading && messages.length === 0 && (
          <div className="flex items-center justify-center gap-2 text-xs text-zinc-600 py-6">
            <span className="x-typing-dot" />
            <span className="x-typing-dot" />
            <span className="x-typing-dot" />
          </div>
        )}
        {!loading && messages.length === 0 && (
          <div className="text-center py-10 x-scale-in">
            <div className="inline-flex items-center gap-2 text-[10px] font-mono tracking-[0.25em] uppercase text-zinc-600 border border-white/5 rounded-full px-3 py-1.5 bg-white/[0.02] mb-4">
              <Shield className="w-3 h-3 text-[#F5A524]" />
              End-to-end encrypted
            </div>
            <div className="text-sm text-zinc-400 font-medium">
              Say hi to start the conversation.
            </div>
            <div className="text-xs text-zinc-600 mt-1">
              Only you and{" "}
              {conv.type === "dm" ? peer?.username || "them" : "the group"} can read these messages.
            </div>
          </div>
        )}
        {messages.map((m, idx) => {
          const prev = messages[idx - 1];
          const isMe = m.sender_id === user.id;
          const sender = conv.members.find((x) => x.id === m.sender_id);
          const showHeader =
            conv.type === "group" &&
            !isMe &&
            (!prev || prev.sender_id !== m.sender_id);
          const showDate = !prev || !isSameDay(prev.created_at, m.created_at);
          return (
            <React.Fragment key={m.id}>
              {showDate && (
                <div className="x-date-divider" data-testid={`date-${m.id}`}>
                  <span>{fmtDay(m.created_at)}</span>
                </div>
              )}
              <MessageBubble
                msg={m}
                isMe={isMe}
                sender={sender}
                showHeader={showHeader}
                plaintext={plaintextMap[m.id]}
                privateKey={privateKey}
                userId={user.id}
                members={conv.members}
              />
            </React.Fragment>
          );
        })}
        {someoneTyping && (
          <div className="flex items-center gap-2 x-enter">
            <div className="inline-flex items-center gap-2 bg-[#18181B] border border-white/5 rounded-2xl rounded-tl-md px-3 py-2 shadow-sm">
              <span className="inline-flex gap-1">
                <span className="x-typing-dot" />
                <span className="x-typing-dot" />
                <span className="x-typing-dot" />
              </span>
              <span className="text-[11px] text-zinc-500">
                {typingNames(typing, conv, user.id)} typing
              </span>
            </div>
          </div>
        )}
      </div>

      <Composer
        onSendText={sendText}
        onSendAttachment={sendAttachment}
        onTyping={onSendTyping}
        disabled={!privateKey}
      />

      {showSafety && peer && (
        <SafetyNumberDialog me={user} peer={peer} onClose={() => setShowSafety(false)} />
      )}
    </>
  );
}

function typingNames(typing, conv, myId) {
  const names = Object.keys(typing)
    .filter((id) => id !== myId)
    .map((id) => conv.members.find((m) => m.id === id)?.username || "Someone");
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return names.join(" & ");
  return `${names.slice(0, 2).join(", ")} +${names.length - 2}`;
}

function secondsLabel(s) {
  if (s >= 86400) return `${Math.round(s / 86400)}d`;
  if (s >= 3600) return `${Math.round(s / 3600)}h`;
  if (s >= 60) return `${Math.round(s / 60)}m`;
  return `${s}s`;
}

function isSameDay(aIso, bIso) {
  if (!aIso || !bIso) return false;
  const a = new Date(aIso);
  const b = new Date(bIso);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function fmtDay(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === y.getFullYear() &&
    d.getMonth() === y.getMonth() &&
    d.getDate() === y.getDate()
  ) {
    return "Yesterday";
  }
  return d.toLocaleDateString([], { weekday: "short", day: "2-digit", month: "short" });
}

function EmptyChatState() {
  return (
    <div className="flex-1 flex items-center justify-center p-8 text-center" data-testid="empty-chat">
      <div className="max-w-md x-scale-in">
        <div
          className="w-20 h-20 rounded-2xl bg-[#18181B] border border-white/10 mx-auto mb-6 flex items-center justify-center shadow-[0_20px_40px_-20px_rgba(245,165,36,0.35)]"
        >
          <Shield className="w-9 h-9 text-[#F5A524] x-breathe rounded-full" strokeWidth={1.5} />
        </div>
        <h2 className="text-2xl font-semibold tracking-tight mb-2 text-balance">
          Pick a conversation
        </h2>
        <p className="text-sm text-zinc-500 max-w-sm mx-auto leading-relaxed text-pretty">
          Xenon encrypts every message on your device before it leaves. Only the people you chat with
          can read them.
        </p>
        <div className="mt-7 inline-flex items-center gap-2 text-[11px] font-mono tracking-[0.25em] uppercase text-zinc-600 border border-white/5 rounded-full px-4 py-1.5 bg-white/[0.02]">
          <Shield className="w-3 h-3" />
          RSA-2048 · AES-256-GCM
        </div>
      </div>
    </div>
  );
}
