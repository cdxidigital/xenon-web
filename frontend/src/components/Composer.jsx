import React, { useEffect, useRef, useState } from "react";
import { Paperclip, Send, Mic, Image as ImageIcon, File as FileIcon, Smile, X } from "lucide-react";
import { toast } from "@/components/Toaster";
import { logger } from "@/lib/logger";
import {
  MAX_UPLOAD_BYTES,
  MAX_VOICE_RECORDING_SECONDS,
  TYPING_DEBOUNCE_MS,
} from "@/lib/constants";

const MAX_UPLOAD_LABEL = `${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB`;

const EMOJIS = ["😀","😂","😍","😎","😢","😡","🔥","👍","👎","🙏","💯","🎉","❤️","✨","🚀","🌚","👀","😴","🤝","🫡"];

export default function Composer({ onSendText, onSendAttachment, onTyping, disabled }) {
  const [text, setText] = useState("");
  const [showEmoji, setShowEmoji] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const imgInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const typingTimerRef = useRef(null);
  const isTypingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (isTypingRef.current) onTyping?.(false);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signalTyping = () => {
    if (!isTypingRef.current) {
      isTypingRef.current = true;
      onTyping?.(true);
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      isTypingRef.current = false;
      onTyping?.(false);
    }, TYPING_DEBOUNCE_MS);
  };

  const send = async () => {
    const txt = text.trim();
    if (!txt) return;
    setText("");
    setShowEmoji(false);
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTyping?.(false);
    }
    await onSendText(txt);
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const pickImage = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) {
      toast(`Max ${MAX_UPLOAD_LABEL}`, "error");
      return;
    }
    onSendAttachment(f, "image");
  };

  const pickFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) {
      toast(`Max ${MAX_UPLOAD_LABEL}`, "error");
      return;
    }
    onSendAttachment(f, "file");
  };

  return (
    <div className="relative border-t border-white/5 bg-[#09090B] p-3" data-testid="composer">
      {showEmoji && (
        <div
          className="absolute bottom-[64px] left-3 z-20 bg-[#18181B] border border-white/10 rounded-xl p-3 grid grid-cols-10 gap-1.5 shadow-xl max-w-[340px]"
          data-testid="emoji-picker"
        >
          {EMOJIS.map((e) => (
            <button
              key={e}
              className="w-7 h-7 rounded hover:bg-white/10 text-xl leading-none"
              onClick={() => {
                setText((t) => t + e);
                setShowEmoji(false);
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}

      {menuOpen && (
        <div
          className="absolute bottom-[64px] right-3 z-20 bg-[#18181B] border border-white/10 rounded-xl p-2 w-48 shadow-xl"
          data-testid="attach-menu"
        >
          <button
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-white/5 text-sm text-left"
            onClick={() => {
              setMenuOpen(false);
              imgInputRef.current?.click();
            }}
            data-testid="attach-image"
          >
            <ImageIcon className="w-4 h-4 text-[#60A5FA]" />
            Image
          </button>
          <button
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-white/5 text-sm text-left"
            onClick={() => {
              setMenuOpen(false);
              fileInputRef.current?.click();
            }}
            data-testid="attach-file"
          >
            <FileIcon className="w-4 h-4 text-[#34D399]" />
            File
          </button>
        </div>
      )}

      <div className="flex items-end gap-2 bg-[#18181B] border border-white/10 rounded-2xl p-2" data-testid="composer-input-wrap">
        <button
          className="x-btn-icon !w-9 !h-9"
          onClick={() => {
            setMenuOpen((v) => !v);
            setShowEmoji(false);
          }}
          disabled={disabled}
          data-testid="attach-btn"
          aria-label="attach"
        >
          <Paperclip className="w-[18px] h-[18px]" />
        </button>
        <button
          className="x-btn-icon !w-9 !h-9"
          onClick={() => {
            setShowEmoji((v) => !v);
            setMenuOpen(false);
          }}
          disabled={disabled}
          data-testid="emoji-btn"
          aria-label="emoji"
        >
          <Smile className="w-[18px] h-[18px]" />
        </button>
        <textarea
          className="flex-1 bg-transparent outline-none resize-none text-sm py-1.5 px-1 max-h-[120px] min-h-[24px] text-white placeholder:text-zinc-500"
          placeholder={disabled ? "Loading keys…" : "Type a message"}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            signalTyping();
          }}
          onKeyDown={onKeyDown}
          rows={1}
          disabled={disabled}
          data-testid="composer-input"
        />

        {text.trim() ? (
          <button
            className="x-btn x-btn-primary !px-4 !py-2"
            onClick={send}
            disabled={disabled}
            data-testid="send-btn"
            aria-label="send"
          >
            <Send className="w-4 h-4" />
          </button>
        ) : (
          <VoiceRecordButton onSend={(blob, durMs) => onSendAttachment(blob, "voice", { duration_ms: durMs })} disabled={disabled} />
        )}
      </div>

      <input ref={imgInputRef} type="file" accept="image/*" hidden onChange={pickImage} data-testid="img-input" />
      <input ref={fileInputRef} type="file" hidden onChange={pickFile} data-testid="file-input" />
    </div>
  );
}

function VoiceRecordButton({ onSend, disabled }) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const mediaRef = useRef(null);
  const chunksRef = useRef([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef(null);
  const streamRef = useRef(null);
  const cancelRef = useRef(false);

  const stop = (send) => {
    cancelRef.current = !send;
    const m = mediaRef.current;
    if (m && m.state !== "inactive") m.stop();
    if (timerRef.current) clearInterval(timerRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
  };

  const pickMime = () => {
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus",
      "audio/mp4",
    ];
    for (const m of candidates) {
      if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.(m)) {
        return m;
      }
    }
    return "";
  };

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Microphone not supported", "error");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      toast("Audio recording not supported on this browser", "error");
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      logger.warn("media", "mic permission denied", err?.name);
      toast("Microphone access denied", "error");
      return;
    }
    streamRef.current = stream;
    try {
      const mime = pickMime();
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      const recMime = rec.mimeType || mime || "audio/webm";
      mediaRef.current = rec;
      chunksRef.current = [];
      cancelRef.current = false;
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onerror = (e) => {
        logger.error("media", "recorder error", e?.error?.message);
        toast("Recording failed", "error");
      };
      rec.onstop = () => {
        setRecording(false);
        const dur = Date.now() - startedAtRef.current;
        if (cancelRef.current || chunksRef.current.length === 0) {
          chunksRef.current = [];
          return;
        }
        const blob = new Blob(chunksRef.current, { type: recMime });
        const file = new File([blob], `voice_${Date.now()}.webm`, { type: recMime });
        onSend(file, dur);
      };
      rec.start();
      startedAtRef.current = Date.now();
      setRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => {
        const s = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsed(s);
        if (s >= MAX_VOICE_RECORDING_SECONDS) stop(true);
      }, 250);
    } catch (err) {
      logger.error("media", "failed to start recorder", err);
      toast("Couldn't start recording", "error");
      // Release the mic if we never wired onstop.
      stream.getTracks().forEach((t) => t.stop());
    }
  };

  if (!recording) {
    return (
      <button
        className="x-btn-icon !w-10 !h-10"
        onClick={start}
        disabled={disabled}
        data-testid="voice-btn"
        aria-label="record voice"
      >
        <Mic className="w-5 h-5" />
      </button>
    );
  }

  const mm = Math.floor(elapsed / 60);
  const ss = String(elapsed % 60).padStart(2, "0");
  return (
    <div className="flex items-center gap-2" data-testid="recording-bar">
      <button
        className="x-btn-icon !w-9 !h-9 text-[#F87171]"
        onClick={() => stop(false)}
        data-testid="cancel-voice-btn"
        aria-label="cancel"
      >
        <X className="w-5 h-5" />
      </button>
      <div className="font-mono text-xs text-[#F87171] flex items-center gap-2">
        <span className="inline-block w-2 h-2 rounded-full bg-[#F87171] x-recording" />
        {mm}:{ss}
      </div>
      <button
        className="x-btn x-btn-primary !px-3 !py-2"
        onClick={() => stop(true)}
        data-testid="send-voice-btn"
        aria-label="send voice"
      >
        <Send className="w-4 h-4" />
      </button>
    </div>
  );
}
