import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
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
      <div className="h-screen w-screen flex items-center justify-center bg-[#09090B] text-zinc-500 font-mono text-sm tracking-widest">
        <span className="x-pulse">CONNECTING…</span>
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
          <div className="desktop-brand-tag">XENON / MOBILE</div>
          <h1 className="desktop-brand-title">
            Encrypted<br />
            by design.<br />
            <span style={{ color: "#F5A524" }}>Yours alone.</span>
          </h1>
          <p className="desktop-brand-sub">
            A BBM-style end-to-end encrypted messenger. Your PIN is your identity, your keys
            never leave this device, and vanishing messages actually vanish.
          </p>
          <div className="desktop-brand-install">
            <div className="desktop-install-dot" />
            Tap the share button on your phone and choose
            <strong> Add to Home Screen</strong> to install.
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
