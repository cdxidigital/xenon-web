import axios from "axios";
import { logger } from "@/lib/logger";
import { safeGet, safeSet, safeRemove, safeGetJSON } from "@/lib/storage";
import {
  API_TIMEOUT_MS,
  WS_KEEPALIVE_INTERVAL_MS,
  WS_KEEPALIVE_JITTER_MS,
  WS_RECONNECT_BASE_DELAY_MS,
  WS_RECONNECT_MAX_DELAY_MS,
} from "@/lib/constants";

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

/** URL of the Xenon backend. */
export const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

if (!BACKEND_URL) {
  // Surface this loudly in dev — the app is non-functional without it — but
  // don't throw, so the UI can still render an error state instead of a
  // white screen.
  logger.error(
    "env",
    "REACT_APP_BACKEND_URL is not set. API and WebSocket calls will fail. " +
      "Copy .env.example to .env and set it."
  );
}

/** Full REST prefix, e.g. https://api.example.com/api */
export const API = `${BACKEND_URL || ""}/api`;

// ---------------------------------------------------------------------------
// HTTP client
// ---------------------------------------------------------------------------

export const api = axios.create({
  baseURL: API,
  timeout: API_TIMEOUT_MS,
});

api.interceptors.request.use((cfg) => {
  const token = safeGet("xenon_token");
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    // Keep the error flowing to callers, but also log it centrally so silent
    // `.catch(() => {})` sites at least produce one breadcrumb.
    const status = error?.response?.status;
    const url = error?.config?.url;
    if (status && status >= 500) {
      logger.error("api", `server error ${status} on ${url}`, error?.response?.data);
    } else if (error?.code === "ECONNABORTED") {
      logger.warn("api", `request timeout on ${url}`);
    } else if (!error?.response) {
      logger.warn("api", `network error on ${url}`, error?.message);
    }
    return Promise.reject(error);
  }
);

// ---------------------------------------------------------------------------
// Session helpers (localStorage-backed, but safe in private/SSR contexts)
// ---------------------------------------------------------------------------

/** Return the stored bearer token, or `null` if none / storage unavailable. */
export function getToken() {
  return safeGet("xenon_token");
}

/**
 * Persist the authenticated session. Any argument may be omitted when only
 * updating a subset of fields (e.g. refreshing only the token).
 */
export function setSession(token, user, privateKeyB64, publicKeyB64) {
  if (token) safeSet("xenon_token", token);
  if (user) safeSet("xenon_user", JSON.stringify(user));
  if (privateKeyB64 && user?.id) safeSet(`xenon_priv_${user.id}`, privateKeyB64);
  if (publicKeyB64 && user?.id) safeSet(`xenon_pub_${user.id}`, publicKeyB64);
}

export function getStoredUser() {
  return safeGetJSON("xenon_user", null);
}

export function getStoredPrivateKey(userId) {
  if (!userId) return null;
  return safeGet(`xenon_priv_${userId}`);
}

export function clearSession() {
  const u = getStoredUser();
  safeRemove("xenon_token");
  safeRemove("xenon_user");
  if (u?.id) {
    safeRemove(`xenon_priv_${u.id}`);
    safeRemove(`xenon_pub_${u.id}`);
  }
}

/**
 * Normalize the many shapes of FastAPI / pydantic error payloads into a
 * single human-readable string.
 */
export function formatApiErrorDetail(detail) {
  if (detail == null) return "Something went wrong.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e)))
      .join(" ");
  }
  if (typeof detail.msg === "string") return detail.msg;
  return String(detail);
}

// ---------------------------------------------------------------------------
// WebSocket
// ---------------------------------------------------------------------------

/**
 * Derive the ws/wss URL that corresponds to the configured BACKEND_URL.
 */
function buildWsUrl(token) {
  if (!BACKEND_URL) return "";
  const base = BACKEND_URL.replace(/^https/, "wss").replace(/^http/, "ws");
  return `${base}/api/ws?token=${encodeURIComponent(token)}`;
}

/**
 * Open a raw WebSocket. Prefer `openReconnectingWS` in components — this
 * function is kept as a lower-level primitive and for backwards compatibility.
 *
 * @param {string} token
 * @param {{ onOpen?: Function, onClose?: Function, onError?: Function, onEvent?: (evt: any) => void }} handlers
 */
export function openWS(token, handlers) {
  const ws = new WebSocket(buildWsUrl(token));
  ws.onopen = () => handlers.onOpen?.();
  ws.onclose = (e) => handlers.onClose?.(e);
  ws.onerror = (e) => {
    logger.warn("ws", "socket error", { code: e?.code });
    handlers.onError?.(e);
  };
  ws.onmessage = (e) => {
    let parsed;
    try {
      parsed = JSON.parse(e.data);
    } catch (err) {
      logger.warn("ws", "malformed event", err);
      return;
    }
    try {
      handlers.onEvent?.(parsed);
    } catch (err) {
      logger.error("ws", "handler threw", err);
    }
  };
  return ws;
}

/**
 * Open a WebSocket that auto-reconnects with exponential backoff plus jitter,
 * and pings the server on a regular interval to keep middleboxes happy.
 *
 * Returns an object with a `close()` method and `send(data)` passthrough; the
 * caller should always use these instead of reaching into the underlying ws
 * so that manual closes are not treated as network failures.
 *
 * @param {() => string | null} getTokenFn  Called on every (re)connect so that
 *   a freshly rotated token is picked up automatically.
 * @param {{ onOpen?: Function, onClose?: Function, onError?: Function, onEvent?: (evt: any) => void }} handlers
 */
export function openReconnectingWS(getTokenFn, handlers) {
  let ws = null;
  let closedByUser = false;
  let attempts = 0;
  let reconnectTimer = null;
  let pingTimer = null;

  const clearTimers = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const schedulePing = () => {
    if (pingTimer) clearInterval(pingTimer);
    const jitter = Math.floor(Math.random() * WS_KEEPALIVE_JITTER_MS);
    pingTimer = setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "ping" }));
        } catch (err) {
          logger.warn("ws", "ping failed", err);
        }
      }
    }, WS_KEEPALIVE_INTERVAL_MS + jitter);
  };

  const scheduleReconnect = () => {
    if (closedByUser) return;
    attempts += 1;
    const delay = Math.min(
      WS_RECONNECT_BASE_DELAY_MS * 2 ** Math.min(attempts - 1, 5),
      WS_RECONNECT_MAX_DELAY_MS
    );
    const jitter = Math.floor(Math.random() * 500);
    logger.info("ws", `reconnecting in ${delay + jitter}ms (attempt ${attempts})`);
    reconnectTimer = setTimeout(connect, delay + jitter);
  };

  function connect() {
    reconnectTimer = null;
    const token = getTokenFn?.();
    if (!token) {
      logger.warn("ws", "no token, skipping connect");
      scheduleReconnect();
      return;
    }
    ws = openWS(token, {
      onOpen: () => {
        attempts = 0;
        schedulePing();
        handlers.onOpen?.();
      },
      onEvent: handlers.onEvent,
      onError: handlers.onError,
      onClose: (e) => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        handlers.onClose?.(e);
        if (!closedByUser) scheduleReconnect();
      },
    });
  }

  connect();

  return {
    send(data) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(typeof data === "string" ? data : JSON.stringify(data));
          return true;
        } catch (err) {
          logger.warn("ws", "send failed", err);
          return false;
        }
      }
      return false;
    },
    close() {
      closedByUser = true;
      clearTimers();
      try {
        ws?.close();
      } catch {
        /* noop */
      }
      ws = null;
    },
  };
}
