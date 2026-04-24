import React, { useState } from "react";
import { useAuth } from "@/App";
import { api, setSession, formatApiErrorDetail } from "@/lib/api";
import { generateKeypair } from "@/lib/crypto";
import { toast } from "@/components/Toaster";
import { Copy, Check, Shield, KeyRound, LogIn, UserPlus, Sparkles, Lock, Timer } from "lucide-react";

export default function AuthPage() {
  const [mode, setMode] = useState("register"); // register | login
  return (
    <div className="x-auth-bg min-h-screen flex items-center justify-center p-4 overflow-auto">
      <div className="w-full max-w-lg">
        <div className="flex items-center gap-3 mb-8 justify-center">
          <div className="w-11 h-11 rounded-xl bg-[#F5A524] flex items-center justify-center shadow-[0_8px_24px_-10px_rgba(245,165,36,0.7)]">
            <Shield className="w-[22px] h-[22px] text-black" strokeWidth={2.5} />
          </div>
          <div>
            <div className="text-2xl font-semibold tracking-tight leading-none">XENON</div>
            <div className="text-[10px] text-zinc-500 font-mono tracking-[0.3em] uppercase mt-1">
              encrypted messenger
            </div>
          </div>
        </div>

        <div className="x-card p-6 sm:p-8" data-testid="auth-card">
          <div
            className="relative grid grid-cols-2 gap-1 p-1 bg-[#09090B] border border-white/5 rounded-xl mb-7"
            role="tablist"
          >
            <span
              aria-hidden="true"
              className="absolute top-1 bottom-1 w-[calc(50%-4px)] bg-[#F5A524] rounded-lg transition-transform duration-200 ease-out shadow-[0_4px_14px_-6px_rgba(245,165,36,0.8)]"
              style={{ transform: mode === "register" ? "translateX(0)" : "translateX(calc(100% + 4px))" }}
            />
            <button
              className={`relative z-10 py-2.5 px-3 rounded-lg text-sm font-medium transition-colors ${
                mode === "register" ? "text-black" : "text-zinc-400 hover:text-white"
              }`}
              onClick={() => setMode("register")}
              data-testid="tab-register"
              role="tab"
              aria-selected={mode === "register"}
            >
              <UserPlus className="w-4 h-4 inline mr-1.5 -mt-0.5" />
              Create identity
            </button>
            <button
              className={`relative z-10 py-2.5 px-3 rounded-lg text-sm font-medium transition-colors ${
                mode === "login" ? "text-black" : "text-zinc-400 hover:text-white"
              }`}
              onClick={() => setMode("login")}
              data-testid="tab-login"
              role="tab"
              aria-selected={mode === "login"}
            >
              <LogIn className="w-4 h-4 inline mr-1.5 -mt-0.5" />
              Sign in
            </button>
          </div>

          {mode === "register" ? <RegisterForm /> : <LoginForm />}
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2 max-w-md mx-auto">
          <FeaturePill icon={<Lock className="w-3.5 h-3.5" />} label="E2E encrypted" />
          <FeaturePill icon={<KeyRound className="w-3.5 h-3.5" />} label="Local keys" />
          <FeaturePill icon={<Timer className="w-3.5 h-3.5" />} label="Vanishing msgs" />
        </div>

        <p className="text-center text-[11px] text-zinc-500 mt-5 max-w-sm mx-auto leading-relaxed">
          Keys are generated in your browser and never leave this device.
          Write down your PIN — it&apos;s the only way you&apos;re found.
        </p>
      </div>
    </div>
  );
}

function FeaturePill({ icon, label }) {
  return (
    <div className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-white/[0.02] border border-white/5 text-[11px] text-zinc-400">
      <span className="text-[#F5A524]">{icon}</span>
      <span className="truncate">{label}</span>
    </div>
  );
}

function RegisterForm() {
  const { setUser } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null); // { pin, token, user }
  const [copied, setCopied] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (password !== password2) {
      toast("Passwords do not match", "error");
      return;
    }
    if (password.length < 6) {
      toast("Password must be at least 6 chars", "error");
      return;
    }
    setLoading(true);
    try {
      const { publicKeyB64, privateKeyB64 } = await generateKeypair();
      const { data } = await api.post("/auth/register", {
        username: username.trim(),
        password,
        public_key: publicKeyB64,
      });
      setSession(data.token, data.user, privateKeyB64, publicKeyB64);
      setResult(data);
    } catch (e2) {
      toast(formatApiErrorDetail(e2.response?.data?.detail) || "Registration failed", "error");
    } finally {
      setLoading(false);
    }
  };

  const copyPin = async () => {
    await navigator.clipboard.writeText(result.user.pin);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const enter = () => setUser(result.user);

  if (result) {
    return (
      <div className="text-center x-scale-in" data-testid="register-success">
        <div className="inline-flex items-center gap-2 text-[11px] font-medium tracking-wider uppercase text-[#34D399] bg-[#34D399]/10 border border-[#34D399]/20 px-3 py-1 rounded-full mb-6">
          <Sparkles className="w-3.5 h-3.5" />
          Identity created
        </div>
        <div className="text-xs text-zinc-500 tracking-[0.25em] uppercase mb-3">Your PIN</div>
        <div
          className="x-pin text-4xl sm:text-5xl text-[#F5A524] select-all break-all mb-5 py-5 px-4 rounded-2xl border border-[#F5A524]/20 bg-[#F5A524]/[0.04] x-breathe"
          data-testid="generated-pin"
        >
          {result.user.pin}
        </div>
        <button
          className="x-btn x-btn-secondary mx-auto mb-6"
          onClick={copyPin}
          data-testid="copy-pin-btn"
        >
          {copied ? <Check className="w-4 h-4 text-[#34D399]" /> : <Copy className="w-4 h-4" />}
          {copied ? "Copied" : "Copy PIN"}
        </button>
        <div className="bg-[#09090B] border border-white/5 rounded-xl p-4 text-left text-xs text-zinc-400 leading-relaxed mb-6 flex gap-3">
          <Shield className="w-4 h-4 text-[#F5A524] flex-shrink-0 mt-0.5" />
          <div>
            <div className="text-[#F5A524] font-semibold mb-1">Save this PIN</div>
            Your PIN is how friends find you. We can&apos;t recover it. If you lose it you lose the account.
          </div>
        </div>
        <button
          className="x-btn x-btn-primary w-full"
          onClick={enter}
          data-testid="enter-app-btn"
        >
          Enter Xenon →
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5 block">
          Username (display name)
        </label>
        <input
          className="x-input"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="e.g. aurora"
          maxLength={24}
          required
          autoComplete="username"
          data-testid="register-username"
        />
      </div>
      <div>
        <label className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5 block">
          Password (min 6)
        </label>
        <input
          className="x-input font-mono"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="new-password"
          data-testid="register-password"
        />
      </div>
      <div>
        <label className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5 block">
          Confirm password
        </label>
        <input
          className="x-input font-mono"
          type="password"
          value={password2}
          onChange={(e) => setPassword2(e.target.value)}
          required
          autoComplete="new-password"
          data-testid="register-password-confirm"
        />
      </div>
      <button
        type="submit"
        className="x-btn x-btn-primary w-full mt-2"
        disabled={loading || !username || !password}
        data-testid="register-submit"
      >
        <KeyRound className="w-4 h-4" />
        {loading ? "Generating keys…" : "Generate my PIN"}
      </button>
      <p className="text-[11px] text-zinc-500 text-center pt-1">
        We&apos;ll create an RSA-2048 keypair in your browser and give you an 8-char PIN.
      </p>
    </form>
  );
}

function LoginForm() {
  const { setUser } = useAuth();
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post("/auth/login", {
        pin: pin.toUpperCase().trim(),
        password,
      });
      // Preserve existing keypair for this user if available
      setSession(data.token, data.user, null, null);
      setUser(data.user);
      toast(`Welcome back, ${data.user.username}`);
    } catch (e2) {
      toast(formatApiErrorDetail(e2.response?.data?.detail) || "Login failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5 block">
          Your PIN
        </label>
        <input
          className="x-input x-pin text-lg uppercase"
          value={pin}
          onChange={(e) => setPin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
          placeholder="XXXXXXXX"
          maxLength={8}
          required
          data-testid="login-pin"
        />
      </div>
      <div>
        <label className="text-xs font-medium text-zinc-400 tracking-wider uppercase mb-1.5 block">
          Password
        </label>
        <input
          className="x-input font-mono"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="current-password"
          data-testid="login-password"
        />
      </div>
      <button
        type="submit"
        className="x-btn x-btn-primary w-full mt-2"
        disabled={loading || pin.length !== 8 || !password}
        data-testid="login-submit"
      >
        <LogIn className="w-4 h-4" />
        {loading ? "Signing in…" : "Sign in"}
      </button>
      <p className="text-[11px] text-zinc-500 text-center pt-1">
        Note: private keys live only on the device where you registered. Logging in on a new device
        will not decrypt old messages.
      </p>
    </form>
  );
}
