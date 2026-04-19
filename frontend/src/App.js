import React, { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import "@/App.css";
import {
  LockKey,
  LockKeyOpen,
  FileArrowDown,
  FileArrowUp,
  Key,
  Copy,
  Check,
  X,
  ArrowClockwise,
  ShieldCheck,
  Terminal,
  Cpu,
  Fingerprint,
  Eye,
  EyeSlash,
  Trash,
  Warning,
} from "@phosphor-icons/react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// ---------- helpers ----------
const scorePassword = (pw) => {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 14) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(s, 4);
};
const strengthLabel = ["EMPTY", "WEAK", "FAIR", "GOOD", "STRONG"];

const HISTORY_KEY = "xenon_history_v1";
const loadHistory = () => {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  } catch {
    return [];
  }
};
const saveHistory = (list) => localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 40)));

const fmtBytes = (n) => {
  if (n == null) return "-";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ---------- UI atoms ----------
const SectionLabel = ({ children, testid }) => (
  <div className="xenon-label" data-testid={testid}>
    {children}
  </div>
);

const StrengthMeter = ({ score }) => (
  <div className="mt-2" data-testid="password-strength-meter">
    <div className="flex gap-1">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className={`strength-seg ${
            i < score ? (score <= 1 ? "weak" : score === 2 ? "medium" : "strong") : ""
          }`}
        />
      ))}
    </div>
    <div className="mt-2 text-[10px] tracking-[0.25em] font-mono text-zinc-500">
      STRENGTH: <span className="text-zinc-300">{strengthLabel[score]}</span>
    </div>
  </div>
);

const Toast = ({ msg, tone = "ok", onClose }) => {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onClose, 2400);
    return () => clearTimeout(t);
  }, [msg, onClose]);
  if (!msg) return null;
  return (
    <div className={`xenon-toast ${tone === "error" ? "error" : ""}`} data-testid="toast">
      {msg}
    </div>
  );
};

// ---------- Header ----------
const Header = ({ algorithm, setAlgorithm }) => (
  <header
    className="sticky top-0 z-40 border-b border-zinc-800"
    style={{ background: "#0A0A0A" }}
  >
    <div className="max-w-screen-2xl mx-auto px-4 sm:px-8 flex items-center gap-6 h-16">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 border border-[#E5FF00] flex items-center justify-center">
          <Terminal size={18} weight="bold" color="#E5FF00" />
        </div>
        <div className="font-mono font-black text-lg tracking-tighter">
          XENON<span className="text-[#E5FF00]">_</span>ENCRYPT
        </div>
        <div className="font-mono text-[10px] tracking-[0.25em] text-zinc-500 border border-zinc-800 px-2 py-0.5">
          V1.0.0
        </div>
      </div>

      <div className="flex-1" />

      <div className="hidden md:flex items-center gap-3">
        <span className="xenon-label !mb-0">Algorithm</span>
        <select
          data-testid="algorithm-selector"
          className="xenon-input !py-1.5 !w-auto cursor-pointer"
          value={algorithm}
          onChange={(e) => setAlgorithm(e.target.value)}
        >
          <option value="aes-256-gcm">AES-256-GCM</option>
          <option value="chacha20-poly1305">ChaCha20-Poly1305</option>
        </select>
      </div>

      <div className="flex items-center gap-2 border border-zinc-800 px-3 py-1.5" data-testid="secure-status">
        <span className="xenon-blink w-2 h-2 bg-[#E5FF00]" />
        <span className="font-mono text-[10px] tracking-[0.2em] text-zinc-300">SECURE_CHANNEL</span>
      </div>
    </div>
  </header>
);

// ---------- Left Sidebar ----------
const ConfigSidebar = ({ algorithm, setAlgorithm, password, setPassword, showPw, setShowPw }) => {
  const score = scorePassword(password);
  return (
    <aside className="lg:col-span-3 border-r border-zinc-800 p-6 space-y-8" data-testid="config-sidebar">
      <div>
        <SectionLabel>[01] Cipher</SectionLabel>
        <div className="space-y-2">
          {[
            { id: "aes-256-gcm", name: "AES-256-GCM", sub: "Authenticated • 128-bit tag" },
            { id: "chacha20-poly1305", name: "ChaCha20-Poly1305", sub: "Stream cipher • mobile-fast" },
          ].map((a) => (
            <button
              key={a.id}
              data-testid={`algo-${a.id}`}
              onClick={() => setAlgorithm(a.id)}
              className={`w-full text-left p-3 border transition-colors ${
                algorithm === a.id
                  ? "border-[#E5FF00] bg-[#E5FF00]/5"
                  : "border-zinc-800 hover:border-zinc-600"
              }`}
            >
              <div
                className={`font-mono text-sm font-bold ${
                  algorithm === a.id ? "text-[#E5FF00]" : "text-white"
                }`}
              >
                {a.name}
              </div>
              <div className="font-mono text-[10px] tracking-wider text-zinc-500 mt-1">{a.sub}</div>
            </button>
          ))}
        </div>
      </div>

      <div>
        <SectionLabel>[02] Key Derivation</SectionLabel>
        <div className="font-mono text-xs text-zinc-400 border border-zinc-800 p-3 space-y-1">
          <div>PBKDF2<span className="text-zinc-600">/</span>SHA-256</div>
          <div className="text-zinc-500">200,000 iterations</div>
          <div className="text-zinc-500">128-bit random salt</div>
        </div>
      </div>

      <div>
        <SectionLabel>[03] Passphrase</SectionLabel>
        <div className="relative">
          <input
            data-testid="password-input"
            type={showPw ? "text" : "password"}
            className="xenon-input pr-10"
            placeholder="type a secret…"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            data-testid="toggle-password-visibility"
            onClick={() => setShowPw((v) => !v)}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-[#E5FF00]"
            type="button"
            aria-label="toggle password visibility"
          >
            {showPw ? <EyeSlash size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <StrengthMeter score={score} />
      </div>

      <div className="border border-zinc-800 p-3 flex gap-3">
        <ShieldCheck size={22} weight="duotone" color="#E5FF00" className="flex-shrink-0 mt-0.5" />
        <p className="text-[11px] leading-relaxed text-zinc-400">
          All crypto runs on the server with authenticated ciphers. Your password is never stored —
          only used to derive a key in-memory for a single request.
        </p>
      </div>
    </aside>
  );
};

// ---------- Text Panel ----------
const TextPanel = ({ algorithm, password, pushHistory, toast }) => {
  const [plaintext, setPlaintext] = useState("");
  const [ciphertext, setCiphertext] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");

  const copy = async (text, tag) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(tag);
      setTimeout(() => setCopied(""), 1200);
    } catch {
      toast("Copy failed", "error");
    }
  };

  const encrypt = async () => {
    if (!plaintext.trim()) return toast("Plaintext is empty", "error");
    if (!password) return toast("Passphrase required", "error");
    setBusy(true);
    try {
      const { data } = await axios.post(`${API}/encrypt/text`, {
        plaintext,
        password,
        algorithm,
      });
      setCiphertext(data.ciphertext);
      pushHistory({ type: "ENCRYPT", mode: "TEXT", algorithm: data.algorithm, size: data.bytes_out });
      toast("Encrypted");
    } catch (e) {
      toast(e.response?.data?.detail || "Encryption failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const decrypt = async () => {
    if (!ciphertext.trim()) return toast("Ciphertext is empty", "error");
    if (!password) return toast("Passphrase required", "error");
    setBusy(true);
    try {
      const { data } = await axios.post(`${API}/decrypt/text`, {
        ciphertext,
        password,
      });
      setPlaintext(data.plaintext);
      pushHistory({ type: "DECRYPT", mode: "TEXT", algorithm: data.algorithm, size: data.plaintext.length });
      toast("Decrypted");
    } catch (e) {
      toast(e.response?.data?.detail || "Decryption failed", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 space-y-6" data-testid="text-panel">
      <div className="grid lg:grid-cols-2 gap-0 border border-zinc-800">
        <div className="p-5 border-b lg:border-b-0 lg:border-r border-zinc-800">
          <div className="flex items-center justify-between mb-3">
            <SectionLabel>Plaintext Input</SectionLabel>
            <button
              className="btn-ghost"
              onClick={() => copy(plaintext, "pt")}
              data-testid="copy-plaintext"
              type="button"
            >
              {copied === "pt" ? <Check size={12} /> : <Copy size={12} />}
              <span className="ml-1">{copied === "pt" ? "Copied" : "Copy"}</span>
            </button>
          </div>
          <textarea
            data-testid="plaintext-input"
            className="xenon-textarea ciphertext"
            placeholder="Enter any text to encrypt…"
            rows={10}
            value={plaintext}
            onChange={(e) => setPlaintext(e.target.value)}
          />
          <div className="mt-2 font-mono text-[10px] text-zinc-500 tracking-wider">
            {plaintext.length} chars
          </div>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between mb-3">
            <SectionLabel>Ciphertext (base64)</SectionLabel>
            <button
              className="btn-ghost"
              onClick={() => copy(ciphertext, "ct")}
              data-testid="copy-ciphertext"
              type="button"
            >
              {copied === "ct" ? <Check size={12} /> : <Copy size={12} />}
              <span className="ml-1">{copied === "ct" ? "Copied" : "Copy"}</span>
            </button>
          </div>
          <textarea
            data-testid="ciphertext-output"
            className="xenon-textarea ciphertext"
            placeholder="encrypted payload will appear here…"
            rows={10}
            value={ciphertext}
            onChange={(e) => setCiphertext(e.target.value)}
          />
          <div className="mt-2 font-mono text-[10px] text-zinc-500 tracking-wider">
            {ciphertext.length} chars
          </div>
        </div>
      </div>

      {busy && <div className="xenon-loading h-0.5 w-full" />}

      <div className="flex flex-wrap gap-3">
        <button data-testid="encrypt-text-btn" className="btn-primary" onClick={encrypt} disabled={busy}>
          <LockKey size={14} weight="bold" className="inline mr-2 -mt-0.5" />
          Encrypt →
        </button>
        <button data-testid="decrypt-text-btn" className="btn-secondary" onClick={decrypt} disabled={busy}>
          <LockKeyOpen size={14} weight="bold" className="inline mr-2 -mt-0.5" />
          ← Decrypt
        </button>
        <button
          data-testid="clear-text-btn"
          className="btn-ghost ml-auto"
          onClick={() => {
            setPlaintext("");
            setCiphertext("");
          }}
          type="button"
        >
          <Trash size={12} className="inline mr-1" />
          Clear
        </button>
      </div>
    </div>
  );
};

// ---------- File Panel ----------
const FilePanel = ({ algorithm, password, pushHistory, toast }) => {
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  const onPick = (f) => {
    if (!f) return;
    if (f.size > 25 * 1024 * 1024) {
      toast("Max 25 MB", "error");
      return;
    }
    setFile(f);
  };

  const runFile = async (mode) => {
    if (!file) return toast("Pick a file", "error");
    if (!password) return toast("Passphrase required", "error");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("password", password);
      if (mode === "encrypt") form.append("algorithm", algorithm);
      const { data, headers } = await axios.post(`${API}/${mode}/file`, form, {
        responseType: "blob",
      });
      const disposition = headers["content-disposition"] || "";
      const match = /filename="?([^"]+)"?/i.exec(disposition);
      const filename =
        match?.[1] ||
        (mode === "encrypt" ? `${file.name}.xenon` : file.name.replace(/\.xenon$/, "") || "decrypted");
      downloadBlob(data, filename);
      pushHistory({
        type: mode === "encrypt" ? "ENCRYPT" : "DECRYPT",
        mode: "FILE",
        algorithm: mode === "encrypt" ? algorithm : headers["x-xenon-algorithm"] || "-",
        size: data.size,
        name: file.name,
      });
      toast(`${mode === "encrypt" ? "Encrypted" : "Decrypted"} → downloaded`);
    } catch (e) {
      // error is a Blob for failed blob responses — parse it
      let detail = "Operation failed";
      if (e.response?.data instanceof Blob) {
        try {
          const text = await e.response.data.text();
          detail = JSON.parse(text).detail || detail;
        } catch {/* noop */}
      } else {
        detail = e.response?.data?.detail || detail;
      }
      toast(detail, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 space-y-6" data-testid="file-panel">
      <div
        className={`xenon-dropzone ${drag ? "drag" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          onPick(e.dataTransfer.files?.[0]);
        }}
        onClick={() => inputRef.current?.click()}
        data-testid="file-dropzone"
      >
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={(e) => onPick(e.target.files?.[0])}
          data-testid="file-input"
        />
        <FileArrowUp size={36} weight="duotone" color="#E5FF00" />
        <div className="mt-4 font-mono text-sm tracking-widest uppercase text-white">
          {file ? "File selected" : "Drop a file or click to browse"}
        </div>
        <div className="mt-1 font-mono text-[10px] tracking-widest text-zinc-500">MAX 25 MB</div>
        {file && (
          <div className="mt-5 inline-block border border-zinc-800 px-4 py-2 font-mono text-xs">
            <span className="text-[#E5FF00]">{file.name}</span>
            <span className="text-zinc-500 ml-3">{fmtBytes(file.size)}</span>
          </div>
        )}
      </div>

      {busy && <div className="xenon-loading h-0.5 w-full" />}

      <div className="flex flex-wrap gap-3">
        <button data-testid="encrypt-file-btn" className="btn-primary" onClick={() => runFile("encrypt")} disabled={busy || !file}>
          <LockKey size={14} weight="bold" className="inline mr-2 -mt-0.5" />
          Encrypt File
        </button>
        <button data-testid="decrypt-file-btn" className="btn-secondary" onClick={() => runFile("decrypt")} disabled={busy || !file}>
          <FileArrowDown size={14} weight="bold" className="inline mr-2 -mt-0.5" />
          Decrypt .xenon
        </button>
        {file && (
          <button className="btn-ghost ml-auto" onClick={() => setFile(null)} data-testid="clear-file-btn" type="button">
            <X size={12} className="inline mr-1" />
            Remove
          </button>
        )}
      </div>

      <div className="border border-zinc-800 p-4 font-mono text-[11px] leading-relaxed text-zinc-400">
        <span className="text-[#E5FF00]">NOTE //</span> Encrypted files carry a 6-byte XENON1 header
        + cipher tag + 128-bit salt + 96-bit nonce. Use the same passphrase to decrypt.
      </div>
    </div>
  );
};

// ---------- Keys Panel ----------
const KeysPanel = ({ toast }) => {
  const [keys, setKeys] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rsaPlain, setRsaPlain] = useState("");
  const [rsaCipher, setRsaCipher] = useState("");

  const gen = async () => {
    setBusy(true);
    try {
      const { data } = await axios.post(`${API}/keys/generate`);
      setKeys(data);
      toast("RSA-2048 keypair generated");
    } catch {
      toast("Key generation failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied");
    } catch {
      toast("Copy failed", "error");
    }
  };

  const dl = (text, name) => downloadBlob(new Blob([text], { type: "text/plain" }), name);

  const rsaEncrypt = async () => {
    if (!keys?.public_key_pem) return toast("Generate a keypair first", "error");
    if (!rsaPlain.trim()) return toast("Plaintext is empty", "error");
    try {
      const { data } = await axios.post(`${API}/encrypt/rsa`, {
        plaintext: rsaPlain,
        public_key_pem: keys.public_key_pem,
      });
      setRsaCipher(data.ciphertext);
      toast("RSA encrypted");
    } catch (e) {
      toast(e.response?.data?.detail || "RSA encryption failed", "error");
    }
  };

  const rsaDecrypt = async () => {
    if (!keys?.private_key_pem) return toast("Generate a keypair first", "error");
    if (!rsaCipher.trim()) return toast("Ciphertext is empty", "error");
    try {
      const { data } = await axios.post(`${API}/decrypt/rsa`, {
        ciphertext: rsaCipher,
        private_key_pem: keys.private_key_pem,
      });
      setRsaPlain(data.plaintext);
      toast("RSA decrypted");
    } catch (e) {
      toast(e.response?.data?.detail || "RSA decryption failed", "error");
    }
  };

  return (
    <div className="p-6 space-y-6" data-testid="keys-panel">
      <div className="border border-zinc-800 p-5 flex flex-col md:flex-row md:items-center gap-4">
        <Cpu size={32} weight="duotone" color="#E5FF00" />
        <div className="flex-1">
          <div className="font-mono text-sm font-bold tracking-wider">RSA-2048 / OAEP-SHA256</div>
          <div className="font-mono text-[11px] text-zinc-500 mt-1">
            Generates a fresh asymmetric keypair in-memory. Download & keep the private key secret.
          </div>
        </div>
        <button data-testid="generate-keys-btn" className="btn-primary" onClick={gen} disabled={busy}>
          {busy ? (
            <ArrowClockwise size={14} weight="bold" className="inline mr-2 animate-spin" />
          ) : (
            <Key size={14} weight="bold" className="inline mr-2 -mt-0.5" />
          )}
          Generate Keypair
        </button>
      </div>

      {keys && (
        <>
          <div className="border border-zinc-800 p-4 flex items-center gap-3">
            <Fingerprint size={20} weight="duotone" color="#E5FF00" />
            <span className="xenon-label !mb-0">FINGERPRINT</span>
            <span className="font-mono text-xs text-white" data-testid="key-fingerprint">
              {keys.fingerprint}
            </span>
          </div>

          <div className="grid lg:grid-cols-2 gap-0 border border-zinc-800">
            <div className="p-5 border-b lg:border-b-0 lg:border-r border-zinc-800">
              <div className="flex items-center justify-between mb-3">
                <SectionLabel>Public Key (share)</SectionLabel>
                <div className="flex gap-2">
                  <button className="btn-ghost" onClick={() => copy(keys.public_key_pem)} data-testid="copy-pubkey">
                    <Copy size={12} className="inline mr-1" />
                    Copy
                  </button>
                  <button className="btn-ghost" onClick={() => dl(keys.public_key_pem, "xenon_public.pem")} data-testid="dl-pubkey">
                    Download
                  </button>
                </div>
              </div>
              <textarea className="xenon-textarea" rows={8} readOnly value={keys.public_key_pem} data-testid="pubkey-output" />
            </div>
            <div className="p-5">
              <div className="flex items-center justify-between mb-3">
                <SectionLabel>
                  <span className="text-[#FF3B30]">Private Key (secret)</span>
                </SectionLabel>
                <div className="flex gap-2">
                  <button className="btn-ghost" onClick={() => copy(keys.private_key_pem)} data-testid="copy-privkey">
                    <Copy size={12} className="inline mr-1" />
                    Copy
                  </button>
                  <button className="btn-ghost" onClick={() => dl(keys.private_key_pem, "xenon_private.pem")} data-testid="dl-privkey">
                    Download
                  </button>
                </div>
              </div>
              <textarea className="xenon-textarea" rows={8} readOnly value={keys.private_key_pem} data-testid="privkey-output" />
              <div className="mt-2 font-mono text-[10px] text-[#FF3B30] tracking-wider flex items-center gap-1">
                <Warning size={12} weight="fill" /> Never commit or paste this key in public.
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-0 border border-zinc-800">
            <div className="p-5 border-b lg:border-b-0 lg:border-r border-zinc-800">
              <SectionLabel>RSA Plaintext (max 190 bytes)</SectionLabel>
              <textarea
                data-testid="rsa-plaintext"
                className="xenon-textarea ciphertext"
                rows={5}
                value={rsaPlain}
                onChange={(e) => setRsaPlain(e.target.value)}
                placeholder="short message…"
              />
            </div>
            <div className="p-5">
              <SectionLabel>RSA Ciphertext (base64)</SectionLabel>
              <textarea
                data-testid="rsa-ciphertext"
                className="xenon-textarea ciphertext"
                rows={5}
                value={rsaCipher}
                onChange={(e) => setRsaCipher(e.target.value)}
                placeholder="encrypted output…"
              />
            </div>
          </div>

          <div className="flex gap-3">
            <button className="btn-primary" onClick={rsaEncrypt} data-testid="rsa-encrypt-btn">
              Encrypt with Public →
            </button>
            <button className="btn-secondary" onClick={rsaDecrypt} data-testid="rsa-decrypt-btn">
              ← Decrypt with Private
            </button>
          </div>
        </>
      )}
    </div>
  );
};

// ---------- History sidebar ----------
const HistoryPanel = ({ history, clear }) => (
  <aside className="lg:col-span-3 p-6" data-testid="history-panel">
    <div className="flex items-center justify-between mb-4">
      <SectionLabel>[04] Session Log</SectionLabel>
      {history.length > 0 && (
        <button className="btn-ghost" onClick={clear} data-testid="clear-history-btn">
          <Trash size={12} className="inline mr-1" />
          Wipe
        </button>
      )}
    </div>
    {history.length === 0 ? (
      <div className="font-mono text-[11px] text-zinc-600 border border-dashed border-zinc-800 p-4 text-center">
        no operations yet.
        <br />
        encrypt something to begin.
      </div>
    ) : (
      <div>
        {history.map((h, i) => (
          <div className="history-row" key={i}>
            <div className="flex items-center gap-2">
              <span className={h.type === "ENCRYPT" ? "text-[#E5FF00]" : "text-white"}>
                {h.type === "ENCRYPT" ? "▲" : "▼"} {h.type}
              </span>
              <span className="text-zinc-500">·</span>
              <span className="text-zinc-400">{h.mode}</span>
            </div>
            <div className="text-zinc-500 mt-1">
              {h.algorithm} · {fmtBytes(h.size)}
              {h.name && (
                <>
                  {" · "}
                  <span className="text-zinc-300">{h.name}</span>
                </>
              )}
            </div>
            <div className="text-zinc-700 text-[10px] mt-0.5">{new Date(h.ts).toLocaleTimeString()}</div>
          </div>
        ))}
      </div>
    )}
  </aside>
);

// ---------- About ----------
const About = () => (
  <section className="max-w-screen-2xl mx-auto px-4 sm:px-8 py-24 border-t border-zinc-800" data-testid="about-section">
    <div className="xenon-label mb-8">// Guarantees</div>
    <div className="grid lg:grid-cols-2 gap-12 items-start">
      <div className="border border-zinc-800">
        <img
          src="https://static.prod-images.emergentagent.com/jobs/1a387170-fd58-4f88-8e38-a55f8efe1b4d/images/24ba16618f9ae986225c1945705a89c06055391db042f839c62795709e31f2fd.png"
          alt="cryptography"
          className="w-full h-full object-cover"
        />
      </div>
      <div className="space-y-8">
        <h2 className="font-mono font-black text-3xl sm:text-4xl tracking-tighter uppercase leading-[0.95]">
          End-to-end <span className="text-[#E5FF00]">authenticated</span> encryption.
          <br />
          Nothing stored. Nothing leaked.
        </h2>
        <div className="space-y-5 text-zinc-400 text-sm leading-relaxed max-w-prose">
          <p>
            Xenon Encrypt uses <span className="text-white">AES-256-GCM</span> and{" "}
            <span className="text-white">ChaCha20-Poly1305</span> — both authenticated ciphers that
            guarantee ciphertext integrity and reject any tampered payload.
          </p>
          <p>
            Your passphrase is stretched with <span className="text-white">PBKDF2-HMAC-SHA256</span>{" "}
            over <span className="text-white">200,000 iterations</span> and a unique 128-bit salt per
            operation. A fresh 96-bit nonce is generated every time.
          </p>
          <p>
            We never persist your plaintext, ciphertext, passphrase, or generated keys. Everything
            lives in a single request lifecycle, then disappears.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-0 border border-zinc-800">
          {[
            ["256", "bit key"],
            ["200K", "PBKDF2 iter"],
            ["XENON1", "token magic"],
          ].map(([big, small], i) => (
            <div key={i} className={`p-5 ${i < 2 ? "border-r border-zinc-800" : ""}`}>
              <div className="font-mono text-2xl font-black text-[#E5FF00]">{big}</div>
              <div className="font-mono text-[10px] tracking-[0.25em] uppercase text-zinc-500 mt-1">
                {small}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  </section>
);

// ---------- Main App ----------
export default function App() {
  const [algorithm, setAlgorithm] = useState("aes-256-gcm");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [tab, setTab] = useState("text");
  const [toastMsg, setToastMsg] = useState(null);
  const [toastTone, setToastTone] = useState("ok");
  const [history, setHistory] = useState(() => loadHistory());

  const toast = (msg, tone = "ok") => {
    setToastMsg(msg);
    setToastTone(tone);
  };

  const pushHistory = (entry) => {
    const next = [{ ...entry, ts: Date.now() }, ...history].slice(0, 40);
    setHistory(next);
    saveHistory(next);
  };

  const clearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  useEffect(() => {
    // warm up backend
    axios.get(`${API}/`).catch(() => {});
  }, []);

  const tabs = useMemo(
    () => [
      { id: "text", label: "Text", icon: Terminal },
      { id: "file", label: "File", icon: FileArrowUp },
      { id: "keys", label: "Keys", icon: Key },
    ],
    []
  );

  return (
    <div className="App min-h-screen">
      <Header algorithm={algorithm} setAlgorithm={setAlgorithm} />

      {/* Hero strip */}
      <section
        className="border-b border-zinc-800 xenon-noise"
        style={{ background: "#0A0A0A" }}
        data-testid="hero-section"
      >
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-8 py-20 lg:py-28 relative">
          <div className="xenon-label mb-6">/ zero-knowledge encryption toolkit</div>
          <h1 className="font-mono font-black text-5xl sm:text-7xl lg:text-8xl tracking-[-0.04em] uppercase leading-[0.9] max-w-5xl">
            Encrypt <span className="text-[#E5FF00]">anything.</span>
            <br />
            Decrypt <span className="text-zinc-500">only with</span>
            <br />
            the right key<span className="text-[#E5FF00]">.</span>
          </h1>
          <p className="mt-8 max-w-xl text-zinc-400 text-sm leading-relaxed">
            AES-256-GCM · ChaCha20-Poly1305 · RSA-2048/OAEP. Authenticated, auditable, stateless.
            Crunch a secret, send the blob, sleep at night.
          </p>
        </div>
      </section>

      <main className="max-w-screen-2xl mx-auto px-4 sm:px-8 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 border border-zinc-800" data-testid="workspace">
          <ConfigSidebar
            algorithm={algorithm}
            setAlgorithm={setAlgorithm}
            password={password}
            setPassword={setPassword}
            showPw={showPw}
            setShowPw={setShowPw}
          />

          <section className="lg:col-span-6 border-t lg:border-t-0 border-b lg:border-b-0 border-r-0 lg:border-r border-zinc-800">
            <div className="flex border-b border-zinc-800">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    data-testid={`tab-${t.id}`}
                    onClick={() => setTab(t.id)}
                    className={`flex-1 md:flex-initial px-6 py-4 font-mono text-xs tracking-[0.2em] uppercase font-bold border-r border-zinc-800 transition-colors flex items-center gap-2 ${
                      active ? "text-[#E5FF00] border-b-2 border-b-[#E5FF00] bg-[#E5FF00]/5" : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    <Icon size={14} weight={active ? "fill" : "regular"} />
                    {t.label}
                  </button>
                );
              })}
              <div className="flex-1 hidden md:block" />
            </div>

            {tab === "text" && (
              <TextPanel algorithm={algorithm} password={password} pushHistory={pushHistory} toast={toast} />
            )}
            {tab === "file" && (
              <FilePanel algorithm={algorithm} password={password} pushHistory={pushHistory} toast={toast} />
            )}
            {tab === "keys" && <KeysPanel toast={toast} />}
          </section>

          <HistoryPanel history={history} clear={clearHistory} />
        </div>
      </main>

      <About />

      <footer className="border-t border-zinc-800 py-6">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-8 flex flex-col md:flex-row justify-between items-center gap-3 font-mono text-[10px] tracking-[0.25em] uppercase text-zinc-600">
          <div>XENON_ENCRYPT · built for paranoid engineers</div>
          <div>© {new Date().getFullYear()} · NO TRACKERS · NO STORAGE</div>
        </div>
      </footer>

      <Toast msg={toastMsg} tone={toastTone} onClose={() => setToastMsg(null)} />
    </div>
  );
}
