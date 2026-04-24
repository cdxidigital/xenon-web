import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, formatApiErrorDetail } from "@/lib/api";
import { decryptMessage, encryptForRecipients } from "@/lib/crypto";
import { logger } from "@/lib/logger";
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
    if (!conv) return undefined;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const { data } = await api.get(`/conversations/${conv.id}/messages`);
        if (cancelled) return;
        setMessages(data);
      } catch (err) {
        if (!cancelled) {
          logger.warn("api", "load messages failed", err?.response?.status);
          toast("Couldn't load messages", "error");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [conv?.id]);

  // Decrypt messages in parallel as they arrive. Running Promise.all avoids
  // blocking the UI on a serial per-message await loop when a chat has many
  // messages, and `alreadyDecrypted` prevents redoing work we've already done.
  useEffect(() => {
    if (!privateKey || messages.length === 0) return undefined;
    let cancelled = false;

    const pending = messages.filter((m) => plaintextMap[m.id] === undefined);
    if (pending.length === 0) return undefined;

    (async () => {
      const results = await Promise.all(
        pending.map(async (m) => {
          if (m.kind === "text") {
            try {
              return [m.id, await decryptMessage(m, user.id, privateKey)];
            } catch (err) {
              logger.warn("crypto", `decrypt failed for ${m.id}`, err?.message);
              return [m.id, "[Cannot decrypt on this device]"];
            }
          }
          if (m.kind === "image" || m.kind === "file" || m.kind === "voice") {
            // Attachments have an optional encrypted caption/filename.
            try {
              const txt = await decryptMessage(m, user.id, privateKey);
              return [m.id, txt || ""];
            } catch {
              return [m.id, ""];
            }
          }
          return [m.id, ""];
        })
      );
      if (cancelled) return;
      setPlaintextMap((prev) => {
        const next = { ...prev };
        for (const [id, txt] of results) next[id] = txt;
        return next;
      });
    })();

    return () => {
      cancelled = true;
    };
    // plaintextMap intentionally omitted — including it would cause a loop.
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
          api.post(`/conversations/${conv.id}/read`).catch((err) => {
            logger.info("api", "mark-read failed", err?.response?.status);
          });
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
        const { ciphertext, iv, encrypted_keys } = await encryptForRecipients(
          text,
          recipients
        );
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
      } catch (err) {
        logger.warn("api", "send text failed", err?.response?.status);
        toast(formatApiErrorDetail(err?.response?.data?.detail) || "Failed to send", "error");
      }
    },
    [conv, recipients]
  );

  const sendAttachment = useCallback(
    async (file, kind, extra = {}) => {
      if (!conv) return;
      try {
        // Step 1: upload the file bytes. NOTE: attachments are currently stored
        // as plaintext on the server; only the caption/filename in the message
        // itself is end-to-end encrypted. See README for the upgrade path.
        const fd = new FormData();
        fd.append("file", file, file.name || `upload.${kind}`);
        const { data: up } = await api.post("/uploads", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        // Step 2: E2E-encrypt a small caption (file name) for recipients.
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
      } catch (err) {
        logger.warn("api", "send attachment failed", err?.response?.status);
        toast(formatApiErrorDetail(err?.response?.data?.detail) || "Upload failed", "error");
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
      toast(
        seconds === 0 ? "Disappearing off" : `Disappearing in ${secondsLabel(seconds)}`
      );
      setMenuOpen(false);
    } catch (err) {
      logger.warn("api", "set disappearing failed", err?.response?.status);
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
                <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? "bg-[#34D399]" : "bg-zinc-600"}`} />
                {isOnline ? "Online" : "Offline"}
                <span className="x-pin text-[10px] text-zinc-500">· {peer?.pin}</span>
              </>
            ) : (
              <>
                <Users className="w-3 h-3" />
                {conv.members.length} members
              </>
            )}
            {conv.disappearing_seconds > 0 && (
              <span className="flex items-center gap-1 text-[#F5A524]">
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
          <div className="text-center text-xs text-zinc-600 py-6">Loading…</div>
        )}
        {!loading && messages.length === 0 && (
          <div className="text-center text-sm text-zinc-500 py-10">
            <Shield className="w-5 h-5 mx-auto mb-2 text-zinc-700" />
            Messages in this chat are end-to-end encrypted.
            <br />
            Say hi to start the conversation.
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
          return (
            <MessageBubble
              key={m.id}
              msg={m}
              isMe={isMe}
              sender={sender}
              showHeader={showHeader}
              plaintext={plaintextMap[m.id]}
              privateKey={privateKey}
              userId={user.id}
              members={conv.members}
            />
          );
        })}
        {someoneTyping && (
          <div className="flex items-center gap-2 text-xs text-zinc-500 px-2 py-1">
            <span className="inline-flex gap-1">
              <span className="x-typing-dot" />
              <span className="x-typing-dot" />
              <span className="x-typing-dot" />
            </span>
            <span>
              {typingNames(typing, conv, user.id)} typing…
            </span>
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

function EmptyChatState() {
  return (
    <div className="flex-1 flex items-center justify-center p-8 text-center" data-testid="empty-chat">
      <div className="max-w-md">
        <div
          className="w-20 h-20 rounded-2xl bg-[#18181B] border border-white/10 mx-auto mb-6 flex items-center justify-center"
        >
          <Shield className="w-9 h-9 text-[#F5A524]" strokeWidth={1.5} />
        </div>
        <h2 className="text-2xl font-semibold tracking-tight mb-2">
          Pick a conversation
        </h2>
        <p className="text-sm text-zinc-500 max-w-sm mx-auto leading-relaxed">
          Xenon encrypts every message on your device before it leaves. Only the people you chat with
          can read them.
        </p>
        <div className="mt-7 inline-flex items-center gap-2 text-[11px] font-mono tracking-widest uppercase text-zinc-600 border border-white/5 rounded-full px-4 py-1.5">
          <Shield className="w-3 h-3" />
          RSA-2048 · AES-256-GCM
        </div>
      </div>
    </div>
  );
}
