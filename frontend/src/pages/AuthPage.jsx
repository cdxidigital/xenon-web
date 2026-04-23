import React, { useState } from "react";
import { useAuth } from "@/App";
import { api, setSession, formatApiErrorDetail } from "@/lib/api";
import { generateKeypair } from "@/lib/crypto";
import { toast } from "@/components/Toaster";
import { Copy, Check, Shield, KeyRound, LogIn, UserPlus, Sparkles } from "lucide-react";

export default function AuthPage() {
  const [mode, setMode] = useState("register"); // register | login
  return (
    <div className="x-auth-bg min-h-screen flex items-center justify-center p-4 overflow-auto">
      <div className="w-full max-w-lg">
        <div className="flex items-center gap-3 mb-10 justify-center">
          <div className="w-10 h-10 rounded-xl bg-[#F5A524] flex items-center justify-center">
            <Shield className="w-5 h-5 text-black" strokeWidth={2.5} />
          </div>
          <div>
            <div className="text-2xl font-semibold tracking-tight">XENON</div>
            <div className="text-xs text-zinc-500 font-mono tracking-[0.25em] uppercase -mt-0.5">
              encrypted messenger
            </div>
          </div>
        </div>

        <div className="x-card p-6 sm:p-8" data-testid="auth-card">
          <div className="flex gap-1 p-1 bg-[#09090B] border border-[#27272A]/70 rounded-xl mb-7">
            <button
              className={`flex-1 py-2.5 px-3 rounded-lg text-sm font-medium transition-colors ${
                mode === "register" ? "bg-[#F5A524] text-black" : "text-zinc-400 hover:text-white"
              }`}
              onClick={() => setMode("register")}
              data-testid="tab-register"
            >
              <UserPlus className="w-4 h-4 inline mr-1.5 -mt-0.5" />
              Create identity
            </button>
            <button
              className={`flex-1 py-2.5 px-3 rounded-lg text-sm font-medium transition-colors ${
                mode === "login" ? "bg-[#F5A524] text-black" : "text-zinc-400 hover:text-white"
              }`}
              onClick={() => setMode("login")}
              data-testid="tab-login"
            >
              <LogIn className="w-4 h-4 inline mr-1.5 -mt-0.5" />
              Sign in
            </button>
          </div>

          {mode === "register" ? <RegisterForm /> : <LoginForm />}
        </div>

        <p className="text-center text-xs text-zinc-500 mt-6 max-w-sm mx-auto leading-relaxed">
          End-to-end encrypted. Keys are generated in your browser and never leave this device.
          Write down your PIN — it&apos;s the only way you&apos;re found.
        </p>
      </div>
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
      <div className="text-center" data-testid="register-success">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#34D399] bg-[#34D399]/10 px-3 py-1 rounded-full mb-5">
          <Sparkles className="w-3.5 h-3.5" />
          Identity created
        </div>
        <div className="text-sm text-zinc-400 mb-2">Your PIN is</div>
        <div
          className="x-pin text-4xl sm:text-5xl text-[#F5A524] select-all break-all mb-5"
          data-testid="generated-pin"
        >
          {result.user.pin}
        </div>
        <button
          className="x-btn x-btn-secondary mx-auto mb-6"
          onClick={copyPin}
          data-testid="copy-pin-btn"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copied ? "Copied" : "Copy PIN"}
        </button>
        <div className="bg-[#09090B] border border-[#27272A] rounded-xl p-4 text-left text-xs text-zinc-400 leading-relaxed mb-6">
          <div className="text-[#F5A524] font-semibold mb-2">Save this PIN</div>
          Your PIN is how friends find you. We can&apos;t recover it. If you lose it you lose the account.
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
