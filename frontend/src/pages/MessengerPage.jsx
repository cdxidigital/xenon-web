import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/App";
import { api, getToken, openReconnectingWS } from "@/lib/api";
import { importPrivateKey } from "@/lib/crypto";
import { extractPin } from "@/lib/pinFromUrl";
import { safeGet, safeRemove } from "@/lib/storage";
import { logger } from "@/lib/logger";
import { PIN_LENGTH } from "@/lib/constants";
import Sidebar from "@/components/Sidebar";
import ChatPane from "@/components/ChatPane";
import ProfileDialog from "@/components/ProfileDialog";
import AddContactDialog from "@/components/AddContactDialog";
import NewChatDialog from "@/components/NewChatDialog";
import NewGroupDialog from "@/components/NewGroupDialog";
import { toast } from "@/components/Toaster";

export default function MessengerPage() {
  const { user, logout } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [presence, setPresence] = useState({}); // { userId: 'online'|'offline' }
  const [typing, setTyping] = useState({}); // { conv_id: { user_id: timestamp } }
  const [privateKey, setPrivateKey] = useState(null); // CryptoKey
  const [showMobileChat, setShowMobileChat] = useState(false);
  const [dialog, setDialog] = useState(null); // 'profile'|'add-contact'|'new-chat'|'new-group'
  const wsRef = useRef(null);
  const messageListenersRef = useRef(new Set()); // ChatPane subscribes to ws events
  const activeIdRef = useRef(null); // up-to-date view of activeId for callbacks
  const [searchParams, setSearchParams] = useSearchParams();

  // Keep the ref in sync so the WebSocket event handler always sees the
  // latest activeId without being torn down and recreated on every change.
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  // ---------------------------------------------------------------------
  // Deep links: ?add=PIN (QR scan), ?action=new-chat|my-qr (PWA shortcuts),
  // ?shared=1&text=... (PWA share target).
  // ---------------------------------------------------------------------
  const pendingAddRef = useRef(null);
  useEffect(() => {
    const q = searchParams.get("add");
    const action = searchParams.get("action");
    const shared = searchParams.get("shared");
    const sharedText =
      searchParams.get("text") || searchParams.get("url") || searchParams.get("title");

    const stored = safeGet("xenon_pending_add");

    let candidate = q || stored || "";
    if (shared && sharedText) {
      const found = extractPin(sharedText);
      if (found) candidate = found;
    }
    const pin = candidate
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, PIN_LENGTH);
    if (pin.length === PIN_LENGTH && pin !== user.pin) {
      pendingAddRef.current = pin;
    }

    if (action === "new-chat") setDialog("new-chat");
    else if (action === "my-qr") setDialog("profile");

    if (stored) safeRemove("xenon_pending_add");
    if (q || action || shared) {
      ["add", "action", "shared", "text", "url", "title"].forEach((k) =>
        searchParams.delete(k)
      );
      setSearchParams(searchParams, { replace: true });
    }
    // Intentionally run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------------
  // Load the private key for this device.
  // ---------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const b64 = safeGet(`xenon_priv_${user.id}`);
      if (!b64) {
        toast(
          "No private key on this device — messages from other devices cannot be decrypted.",
          "warn"
        );
        return;
      }
      try {
        const pk = await importPrivateKey(b64);
        if (!cancelled) setPrivateKey(pk);
      } catch (err) {
        logger.error("crypto", "private key import failed", err);
        toast("Failed to load private key", "error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  const refreshConversations = useCallback(async () => {
    try {
      const { data } = await api.get("/conversations");
      setConversations(data);
    } catch (err) {
      logger.warn("api", "refreshConversations failed", err?.response?.status);
    }
  }, []);

  useEffect(() => {
    refreshConversations();
  }, [refreshConversations]);

  // Once conversations are loaded, auto-open the pending "add by QR" DM.
  useEffect(() => {
    const pin = pendingAddRef.current;
    if (!pin) return;
    pendingAddRef.current = null;
    (async () => {
      try {
        const { data } = await api.post("/conversations/dm", { pin });
        await refreshConversations();
        setActiveId(data.id);
        setShowMobileChat(true);
      } catch (err) {
        logger.info("api", "pending add pin failed", err?.response?.status);
        /* silently ignore bad PIN */
      }
    })();
  }, [refreshConversations]);

  // ---------------------------------------------------------------------
  // WebSocket (auto-reconnecting).
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!getToken()) return undefined;

    const ws = openReconnectingWS(getToken, {
      onOpen: () => logger.info("ws", "connected"),
      onClose: () => logger.info("ws", "closed"),
      onError: (e) => logger.warn("ws", "error", e?.message),
      onEvent: (evt) => handleWsEvent(evt),
    });
    wsRef.current = ws;

    function handleWsEvent(evt) {
      if (evt.type === "presence.snapshot") {
        const p = {};
        (evt.online || []).forEach((id) => {
          p[id] = "online";
        });
        setPresence(p);
        return;
      }
      if (evt.type === "presence") {
        setPresence((prev) => ({ ...prev, [evt.user_id]: evt.status }));
        return;
      }
      if (evt.type === "typing") {
        setTyping((prev) => {
          const byConv = { ...(prev[evt.conversation_id] || {}) };
          if (evt.active) byConv[evt.user_id] = Date.now();
          else delete byConv[evt.user_id];
          return { ...prev, [evt.conversation_id]: byConv };
        });
        return;
      }
      if (evt.type === "message.new") {
        const currentActive = activeIdRef.current;
        setConversations((prev) => {
          const idx = prev.findIndex((c) => c.id === evt.conversation_id);
          if (idx === -1) {
            // Conversation unknown locally — refetch list.
            refreshConversations();
            return prev;
          }
          const isFromMe = evt.message.sender_id === user.id;
          const isActive = evt.conversation_id === currentActive;
          const existing = prev[idx];
          const updated = {
            ...existing,
            last_message_at: evt.message.created_at,
            last_message_preview: {
              kind: evt.message.kind,
              sender_id: evt.message.sender_id,
              created_at: evt.message.created_at,
            },
            unread_count:
              isFromMe || isActive
                ? 0
                : (existing.unread_count || 0) + 1,
          };
          const next = [...prev];
          next[idx] = updated;
          return next.sort(
            (a, b) => new Date(b.last_message_at) - new Date(a.last_message_at)
          );
        });
        messageListenersRef.current.forEach((fn) => {
          try {
            fn(evt);
          } catch (err) {
            logger.error("ws", "listener threw", err);
          }
        });
        return;
      }
      if (evt.type === "message.read") {
        messageListenersRef.current.forEach((fn) => {
          try {
            fn(evt);
          } catch (err) {
            logger.error("ws", "listener threw", err);
          }
        });
        return;
      }
      if (evt.type === "conversation.update") {
        refreshConversations();
      }
    }

    return () => {
      try {
        ws.close();
      } catch (err) {
        logger.warn("ws", "close failed", err);
      }
      wsRef.current = null;
    };
  }, [user.id, refreshConversations]);

  // When activeId changes and the conversation has unread, mark as read.
  useEffect(() => {
    if (!activeId) return;
    const conv = conversations.find((c) => c.id === activeId);
    if (conv && conv.unread_count > 0) {
      api.post(`/conversations/${activeId}/read`).catch((err) => {
        logger.info("api", "mark-read failed", err?.response?.status);
      });
      setConversations((prev) =>
        prev.map((c) => (c.id === activeId ? { ...c, unread_count: 0 } : c))
      );
    }
  }, [activeId, conversations]);

  // Update home-screen app badge and document title with total unread.
  useEffect(() => {
    const total = conversations.reduce((s, c) => s + (c.unread_count || 0), 0);
    try {
      if ("setAppBadge" in navigator) {
        if (total > 0) navigator.setAppBadge(total);
        else navigator.clearAppBadge?.();
      }
    } catch (err) {
      logger.debug("badge", "setAppBadge unsupported", err?.message);
    }
    if (typeof document !== "undefined") {
      document.title = total > 0 ? `(${total}) Xenon` : "Xenon — Encrypted Messenger";
    }
  }, [conversations]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId]
  );

  const sendTypingSignal = useCallback(
    (active) => {
      const id = activeIdRef.current;
      if (!id || !wsRef.current) return;
      wsRef.current.send({ type: "typing", conversation_id: id, active });
    },
    []
  );

  const subscribeToEvents = useCallback((fn) => {
    messageListenersRef.current.add(fn);
    return () => messageListenersRef.current.delete(fn);
  }, []);

  const onPickConversation = useCallback((id) => {
    setActiveId(id);
    setShowMobileChat(true);
  }, []);

  const closeDialog = useCallback(() => setDialog(null), []);

  return (
    <div
      className="App h-screen w-screen flex flex-col bg-[#09090B] text-white overflow-hidden"
      data-testid="messenger-root"
    >
      <div className="flex-1 flex min-h-0 relative">
        {!showMobileChat ? (
          <Sidebar
            user={user}
            conversations={conversations}
            activeId={activeId}
            onPick={onPickConversation}
            presence={presence}
            onOpenProfile={() => setDialog("profile")}
            onAddContact={() => setDialog("add-contact")}
            onNewChat={() => setDialog("new-chat")}
            onNewGroup={() => setDialog("new-group")}
            onLogout={logout}
          />
        ) : (
          <main className="flex-1 flex flex-col bg-[#09090B] x-noise min-w-0">
            <ChatPane
              user={user}
              conv={activeConv}
              privateKey={privateKey}
              presence={presence}
              typing={typing[activeConv?.id] || {}}
              subscribe={subscribeToEvents}
              onSendTyping={sendTypingSignal}
              onConversationUpdated={refreshConversations}
              onBack={() => setShowMobileChat(false)}
            />
          </main>
        )}
      </div>

      {dialog === "profile" && (
        <ProfileDialog user={user} onClose={closeDialog} onLogout={logout} />
      )}
      {dialog === "add-contact" && (
        <AddContactDialog user={user} onClose={closeDialog} onDone={closeDialog} />
      )}
      {dialog === "new-chat" && (
        <NewChatDialog
          user={user}
          onClose={closeDialog}
          onCreated={async (conv) => {
            await refreshConversations();
            setActiveId(conv.id);
            setShowMobileChat(true);
            closeDialog();
          }}
        />
      )}
      {dialog === "new-group" && (
        <NewGroupDialog
          user={user}
          onClose={closeDialog}
          onCreated={async (conv) => {
            await refreshConversations();
            setActiveId(conv.id);
            setShowMobileChat(true);
            closeDialog();
          }}
        />
      )}
    </div>
  );
}
