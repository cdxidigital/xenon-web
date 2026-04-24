import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import "@/App.css";
import { api, clearSession, getStoredUser, getToken } from "@/lib/api";
import { safeSet } from "@/lib/storage";
import { logger } from "@/lib/logger";
import { DESKTOP_MIN_WIDTH_PX } from "@/lib/constants";
import AuthPage from "@/pages/AuthPage";
import MessengerPage from "@/pages/MessengerPage";
import Toaster from "@/components/Toaster";
import ErrorBoundary from "@/components/ErrorBoundary";

const AuthCtx = createContext(null);
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthCtx);

function AuthProvider({ children }) {
  // `null` means we are still checking, `false` means unauthenticated, any
  // object means a signed-in user.
  const [user, setUser] = useState(null);
  const navigate = useNavigate();

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(false);
      return;
    }
    try {
      const { data } = await api.get("/auth/me");
      setUser(data);
    } catch (err) {
      logger.info("auth", "session refresh failed, clearing", err?.response?.status);
      clearSession();
      setUser(false);
    }
  }, []);

  useEffect(() => {
    // Hydrate instantly from the stored user so we don't flash the spinner on
    // every page load, then verify in the background via /auth/me.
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
      <div
        className="h-screen w-screen flex items-center justify-center bg-[#09090B] text-zinc-500 font-mono text-sm tracking-widest"
        role="status"
        aria-live="polite"
      >
        <span className="x-pulse">CONNECTING…</span>
      </div>
    );
  }
  if (!user) {
    // Preserve the ?add=PIN so after auth we can auto-start the chat.
    const add = sp.get("add");
    if (add) safeSet("xenon_pending_add", add.toUpperCase());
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
    <ErrorBoundary>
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
    </ErrorBoundary>
  );
}

function PhoneFrame({ children }) {
  const mediaQuery = `(min-width: ${DESKTOP_MIN_WIDTH_PX}px)`;
  const [isDesktop, setIsDesktop] = useState(
    typeof window !== "undefined" && window.matchMedia(mediaQuery).matches
  );
  useEffect(() => {
    if (typeof window === "undefined") return;
    const m = window.matchMedia(mediaQuery);
    const handler = (e) => setIsDesktop(e.matches);
    // Safari < 14 uses the legacy addListener API.
    if (m.addEventListener) {
      m.addEventListener("change", handler);
      return () => m.removeEventListener("change", handler);
    }
    m.addListener(handler);
    return () => m.removeListener(handler);
  }, [mediaQuery]);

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
