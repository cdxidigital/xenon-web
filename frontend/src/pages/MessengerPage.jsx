import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/App";
import { api, getToken, openWS } from "@/lib/api";
import { importPrivateKey } from "@/lib/crypto";
import { extractPin } from "@/lib/pinFromUrl";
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
  const [typing, setTyping] = useState({}); // { conv_id: { user_id: true } }
  const [privateKey, setPrivateKey] = useState(null); // CryptoKey
  const [showMobileChat, setShowMobileChat] = useState(false);
  const [dialog, setDialog] = useState(null); // 'profile'|'add-contact'|'new-chat'|'new-group'
  const wsRef = useRef(null);
  const messageListenersRef = useRef(new Set()); // chat pane subscribes to ws events
  const [searchParams, setSearchParams] = useSearchParams();

  // Handle deep links: ?add=PIN (QR scan), ?action=new-chat|my-qr (PWA shortcuts),
  // ?shared=1&text=... (PWA share target, scan the shared text for a PIN)
  const pendingAddRef = useRef(null);
  useEffect(() => {
    const q = searchParams.get("add");
    const action = searchParams.get("action");
    const shared = searchParams.get("shared");
    const sharedText =
      searchParams.get("text") || searchParams.get("url") || searchParams.get("title");

    const stored = (() => {
      try {
        return localStorage.getItem("xenon_pending_add");
      } catch {
        return null;
      }
    })();

    let candidate = q || stored || "";
    if (shared && sharedText) {
      const found = extractPin(sharedText);
      if (found) candidate = found;
    }
    const pin = candidate.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    if (pin && pin.length === 8 && pin !== user.pin) {
      pendingAddRef.current = pin;
    }

    if (action === "new-chat") setDialog("new-chat");
    else if (action === "my-qr") setDialog("profile");

    if (stored) {
      try {
        localStorage.removeItem("xenon_pending_add");
      } catch {
        /* noop */
      }
    }
    if (q || action || shared) {
      ["add", "action", "shared", "text", "url", "title"].forEach((k) =>
        searchParams.delete(k)
      );
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load private key from localStorage
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const b64 = localStorage.getItem(`xenon_priv_${user.id}`);
      if (!b64) {
        toast("No private key on this device — messages from other devices cannot be decrypted.", "warn");
        return;
      }
      try {
        const pk = await importPrivateKey(b64);
        if (!cancelled) setPrivateKey(pk);
      } catch {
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
    } catch {
      // noop
    }
  }, []);

  useEffect(() => {
    refreshConversations();
  }, [refreshConversations]);

  // Once conversations are loaded, auto-open the pending "add by QR" DM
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
      } catch {
        /* silently ignore bad PIN */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshConversations]);


  // Open WebSocket
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    const ws = openWS(token, {
      onOpen: () => {
        // ok
      },
      onEvent: (evt) => {
        if (evt.type === "presence.snapshot") {
          const p = {};
          evt.online.forEach((id) => (p[id] = "online"));
          setPresence(p);
        } else if (evt.type === "presence") {
          setPresence((prev) => ({ ...prev, [evt.user_id]: evt.status }));
        } else if (evt.type === "typing") {
          setTyping((prev) => {
            const byConv = { ...(prev[evt.conversation_id] || {}) };
            if (evt.active) byConv[evt.user_id] = Date.now();
            else delete byConv[evt.user_id];
            return { ...prev, [evt.conversation_id]: byConv };
          });
        } else if (evt.type === "message.new") {
          // Bump conversation last message + unread
          setConversations((prev) => {
            const next = prev.map((c) =>
              c.id === evt.conversation_id
                ? {
                    ...c,
                    last_message_at: evt.message.created_at,
                    last_message_preview: {
                      kind: evt.message.kind,
                      sender_id: evt.message.sender_id,
                      created_at: evt.message.created_at,
                    },
                    unread_count:
                      evt.conversation_id === activeId && evt.message.sender_id !== user.id
                        ? 0
                        : (c.unread_count || 0) + (evt.message.sender_id !== user.id ? 1 : 0),
                  }
                : c
            );
            // if conversation is new to this user, refetch list
            if (!next.find((c) => c.id === evt.conversation_id)) {
              refreshConversations();
              return prev;
            }
            // sort by last_message_at desc
            return [...next].sort(
              (a, b) => new Date(b.last_message_at) - new Date(a.last_message_at)
            );
          });
          // notify subscribers
          messageListenersRef.current.forEach((fn) => fn(evt));
        } else if (evt.type === "message.read") {
          messageListenersRef.current.forEach((fn) => fn(evt));
        } else if (evt.type === "conversation.update") {
          refreshConversations();
        }
      },
      onClose: () => {},
      onError: () => {},
    });
    wsRef.current = ws;
    const interval = setInterval(() => {
      try {
        ws.send(JSON.stringify({ type: "ping" }));
      } catch {
        /* noop */
      }
    }, 30000);
    return () => {
      clearInterval(interval);
      ws.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  // When activeId changes and conversation has unread, mark as read
  useEffect(() => {
    if (!activeId) return;
    const conv = conversations.find((c) => c.id === activeId);
    if (conv && conv.unread_count > 0) {
      api.post(`/conversations/${activeId}/read`).catch(() => {});
      setConversations((prev) =>
        prev.map((c) => (c.id === activeId ? { ...c, unread_count: 0 } : c))
      );
    }
  }, [activeId, conversations]);

  // Update home-screen app badge with total unread (PWA Badge API)
  useEffect(() => {
    const total = conversations.reduce((s, c) => s + (c.unread_count || 0), 0);
    try {
      if ("setAppBadge" in navigator) {
        if (total > 0) navigator.setAppBadge(total);
        else navigator.clearAppBadge?.();
      }
    } catch {
      /* unsupported */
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
      if (!activeId || !wsRef.current) return;
      try {
        wsRef.current.send(
          JSON.stringify({ type: "typing", conversation_id: activeId, active })
        );
      } catch {
        /* noop */
      }
    },
    [activeId]
  );

  const subscribeToEvents = useCallback((fn) => {
    messageListenersRef.current.add(fn);
    return () => messageListenersRef.current.delete(fn);
  }, []);

  const onPickConversation = (id) => {
    setActiveId(id);
    setShowMobileChat(true);
  };

  return (
    <div className="App h-screen w-screen flex flex-col bg-[#09090B] text-white overflow-hidden" data-testid="messenger-root">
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
        <ProfileDialog user={user} onClose={() => setDialog(null)} onLogout={logout} />
      )}
      {dialog === "add-contact" && (
        <AddContactDialog
          user={user}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
          }}
        />
      )}
      {dialog === "new-chat" && (
        <NewChatDialog
          user={user}
          onClose={() => setDialog(null)}
          onCreated={async (conv) => {
            await refreshConversations();
            setActiveId(conv.id);
            setShowMobileChat(true);
            setDialog(null);
          }}
        />
      )}
      {dialog === "new-group" && (
        <NewGroupDialog
          user={user}
          onClose={() => setDialog(null)}
          onCreated={async (conv) => {
            await refreshConversations();
            setActiveId(conv.id);
            setShowMobileChat(true);
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
