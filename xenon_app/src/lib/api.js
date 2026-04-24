import Constants from "expo-constants";

export const BACKEND_URL =
  Constants.expoConfig?.extra?.backendUrl ||
  process.env.EXPO_PUBLIC_BACKEND_URL ||
  "http://localhost:8001";
export const API = `${BACKEND_URL}/api`;

let token = null;
export const setToken = (t) => {
  token = t;
};
export const getToken = () => token;

export async function apiFetch(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { ...opts, headers });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json") ? await res.json() : await res.text();
  if (!res.ok) {
    const msg =
      (data && (data.detail?.[0]?.msg || data.detail || data.message)) || res.statusText;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data;
}

export function openWS(t, handlers) {
  const wsUrl =
    BACKEND_URL.replace(/^https/, "wss").replace(/^http/, "ws") +
    `/api/ws?token=${encodeURIComponent(t)}`;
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
