import axios from "axios";

export const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({ baseURL: API });

api.interceptors.request.use((cfg) => {
  const token = localStorage.getItem("xenon_token");
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

export function getToken() {
  return localStorage.getItem("xenon_token");
}

export function setSession(token, user, privateKeyB64, publicKeyB64) {
  if (token) localStorage.setItem("xenon_token", token);
  if (user) localStorage.setItem("xenon_user", JSON.stringify(user));
  if (privateKeyB64) localStorage.setItem(`xenon_priv_${user?.id}`, privateKeyB64);
  if (publicKeyB64) localStorage.setItem(`xenon_pub_${user?.id}`, publicKeyB64);
}

export function getStoredUser() {
  const s = localStorage.getItem("xenon_user");
  return s ? JSON.parse(s) : null;
}

export function getStoredPrivateKey(userId) {
  return localStorage.getItem(`xenon_priv_${userId}`);
}

export function clearSession() {
  const u = getStoredUser();
  localStorage.removeItem("xenon_token");
  localStorage.removeItem("xenon_user");
  if (u?.id) {
    localStorage.removeItem(`xenon_priv_${u.id}`);
    localStorage.removeItem(`xenon_pub_${u.id}`);
  }
}

export function formatApiErrorDetail(detail) {
  if (detail == null) return "Something went wrong.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail
      .map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e)))
      .join(" ");
  if (detail && typeof detail.msg === "string") return detail.msg;
  return String(detail);
}

export function openWS(token, handlers) {
  const wsUrl =
    BACKEND_URL.replace(/^https/, "wss").replace(/^http/, "ws") +
    `/api/ws?token=${encodeURIComponent(token)}`;
  const ws = new WebSocket(wsUrl);
  ws.onopen = () => handlers.onOpen?.();
  ws.onclose = () => handlers.onClose?.();
  ws.onerror = (e) => handlers.onError?.(e);
  ws.onmessage = (e) => {
    try {
      handlers.onEvent?.(JSON.parse(e.data));
    } catch {
      /* noop */
    }
  };
  return ws;
}
