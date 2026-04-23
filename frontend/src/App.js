import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import "@/App.css";
import { api, clearSession, getStoredUser, getToken } from "@/lib/api";
import AuthPage from "@/pages/AuthPage";
import MessengerPage from "@/pages/MessengerPage";
import Toaster from "@/components/Toaster";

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
  if (user === null) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#09090B] text-zinc-500 font-mono text-sm tracking-widest">
        <span className="x-pulse">CONNECTING…</span>
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace />;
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
        <Toaster />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
