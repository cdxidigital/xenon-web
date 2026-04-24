import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import { Shield, Lock, Timer, KeyRound } from "lucide-react";
import "@/App.css";
import { api, clearSession, getStoredUser, getToken } from "@/lib/api";
import AuthPage from "@/pages/AuthPage";
import MessengerPage from "@/pages/MessengerPage";
import Toaster, { toast } from "@/components/Toaster";

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // null = checking, false = unauth, obj = auth
  const navigate = useNavigate();

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(false);
      return;
    }
    try {
      const { data } = await api.get("/auth/me");
      setUser(data);
    } catch {
      clearSession();
      setUser(false);
    }
  }, []);

  useEffect(() => {
    const stored = getStoredUser();
    if (stored && getToken()) setUser(stored);
    refresh();
  }, [refresh]);

  const logout = useCallback(() => {
    clearSession();
    setUser(false);
    navigate("/auth", { replace: true });
  }, [navigate]);

  return (
    <AuthCtx.Provider value={{ user, setUser, refresh, logout }}>
      {children}
    </AuthCtx.Provider>
  );
}

function Protected({ children }) {
  const { user } = useAuth();
  const [sp] = useSearchParams();
  if (user === null) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#09090B] gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#F5A524]/10 border border-[#F5A524]/30 flex items-center justify-center x-breathe">
          <Shield className="w-5 h-5 text-[#F5A524]" strokeWidth={2.5} />
        </div>
        <span className="x-pulse font-mono text-[11px] tracking-[0.35em] text-zinc-500">
          CONNECTING
        </span>
      </div>
    );
  }
  if (!user) {
    // Preserve the ?add=PIN so after auth we can auto-start the chat
    const add = sp.get("add");
    if (add) {
      try {
        localStorage.setItem("xenon_pending_add", add.toUpperCase());
      } catch {
        /* noop */
      }
    }
    return <Navigate to="/auth" replace />;
  }
  return children;
}

function Guest({ children }) {
  const { user } = useAuth();
  if (user && user.id) return <Navigate to="/" replace />;
  return children;
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <PhoneFrame>
          <Routes>
            <Route
              path="/auth"
              element={
                <Guest>
                  <AuthPage />
                </Guest>
              }
            />
            <Route
              path="/"
              element={
                <Protected>
                  <MessengerPage />
                </Protected>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </PhoneFrame>
        <Toaster />
      </AuthProvider>
    </BrowserRouter>
  );
}

function PhoneFrame({ children }) {
  const [isDesktop, setIsDesktop] = React.useState(
    typeof window !== "undefined" && window.matchMedia("(min-width: 900px)").matches
  );
  React.useEffect(() => {
    const m = window.matchMedia("(min-width: 900px)");
    const h = (e) => setIsDesktop(e.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, []);

  if (!isDesktop) return <div className="phone-viewport">{children}</div>;

  return (
    <div className="desktop-stage">
      <div className="desktop-stage-inner">
        <div className="desktop-brand">
          <div className="desktop-brand-tag">XENON · MOBILE</div>
          <h1 className="desktop-brand-title text-balance">
            Encrypted<br />
            by design.<br />
            <span style={{ color: "#F5A524" }}>Yours alone.</span>
          </h1>
          <p className="desktop-brand-sub text-pretty">
            A BBM-style end-to-end encrypted messenger. Your PIN is your identity, your keys
            never leave this device, and vanishing messages actually vanish.
          </p>
          <div className="desktop-brand-features">
            <div className="desktop-brand-feature">
              <span className="desktop-brand-feature-dot"><Lock className="w-3 h-3" strokeWidth={2.5} /></span>
              End-to-end encrypted by default · RSA-2048 · AES-256-GCM
            </div>
            <div className="desktop-brand-feature">
              <span className="desktop-brand-feature-dot"><KeyRound className="w-3 h-3" strokeWidth={2.5} /></span>
              Your private key stays on this device
            </div>
            <div className="desktop-brand-feature">
              <span className="desktop-brand-feature-dot"><Timer className="w-3 h-3" strokeWidth={2.5} /></span>
              Disappearing messages from 30s to 7 days
            </div>
            <div className="desktop-brand-feature">
              <span className="desktop-brand-feature-dot"><Shield className="w-3 h-3" strokeWidth={2.5} /></span>
              Safety numbers · QR handshake · Key backup
            </div>
          </div>
          <div className="desktop-brand-install">
            <div className="desktop-install-dot" />
            Tap the share button on your phone and choose
            <strong>Add to Home Screen</strong> to install.
          </div>
        </div>
        <div className="phone-frame">
          <div className="phone-notch" />
          <div className="phone-screen">{children}</div>
        </div>
      </div>
    </div>
  );
}

export default App;
