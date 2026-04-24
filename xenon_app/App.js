import React, { useEffect, useState, useRef, useCallback } from "react";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import * as Linking from "expo-linking";
import { ActivityIndicator, View } from "react-native";

import AuthScreen from "./src/screens/AuthScreen";
import ChatListScreen from "./src/screens/ChatListScreen";
import ChatScreen from "./src/screens/ChatScreen";
import ProfileScreen from "./src/screens/ProfileScreen";
import AddContactScreen from "./src/screens/AddContactScreen";
import QRScanScreen from "./src/screens/QRScanScreen";
import { setToken, apiFetch, openWS, getToken } from "./src/lib/api";
import { loadSession, saveSession, clearSession } from "./src/lib/storage";
import { extractPin } from "./src/lib/utils";

const Stack = createNativeStackNavigator();

const XenonTheme = {
  ...DefaultTheme,
  dark: true,
  colors: {
    ...DefaultTheme.colors,
    background: "#09090B",
    card: "#09090B",
    text: "#FAFAFA",
    border: "rgba(255,255,255,0.08)",
    primary: "#F5A524",
    notification: "#F5A524",
  },
};

const linking = {
  prefixes: ["xenon://", Linking.createURL("/")],
  config: {
    screens: {
      ChatList: "chats",
      Chat: "chats/:conversationId",
      AddContact: "add/:pin",
      Profile: "profile",
    },
  },
};

export const AppContext = React.createContext(null);

export default function App() {
  const [bootstrap, setBootstrap] = useState("loading");
  const [user, setUser] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [presence, setPresence] = useState({});
  const wsRef = useRef(null);
  const listenersRef = useRef(new Set());

  // Bootstrap session
  useEffect(() => {
    (async () => {
      const s = await loadSession();
      if (!s?.token) return setBootstrap("auth");
      setToken(s.token);
      try {
        const me = await apiFetch("/auth/me");
        setUser(me);
        setBootstrap("app");
      } catch {
        await clearSession();
        setToken(null);
        setBootstrap("auth");
      }
    })();
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      const data = await apiFetch("/conversations");
      setConversations(data);
    } catch {
      /* noop */
    }
  }, []);

  // WebSocket lifecycle
  useEffect(() => {
    if (bootstrap !== "app") return undefined;
    const token = getToken();
    if (!token) return undefined;
    const ws = openWS(token, {
      onEvent: (evt) => {
        if (evt.type === "presence.snapshot") {
          const p = {};
          evt.online.forEach((id) => (p[id] = "online"));
          setPresence(p);
        } else if (evt.type === "presence") {
          setPresence((prev) => ({ ...prev, [evt.user_id]: evt.status }));
        } else if (evt.type === "message.new") {
          setConversations((prev) => {
            const existing = prev.find((c) => c.id === evt.conversation_id);
            if (!existing) {
              refreshConversations();
              return prev;
            }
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
                      evt.message.sender_id !== user.id ? (c.unread_count || 0) + 1 : c.unread_count,
                  }
                : c
            );
            return [...next].sort(
              (a, b) => new Date(b.last_message_at) - new Date(a.last_message_at)
            );
          });
        }
        listenersRef.current.forEach((fn) => fn(evt));
      },
    });
    wsRef.current = ws;
    const ping = setInterval(() => {
      try { ws.send(JSON.stringify({ type: "ping" })); } catch { /* noop */ }
    }, 30000);
    return () => {
      clearInterval(ping);
      ws.close();
    };
  }, [bootstrap, user?.id, refreshConversations]);

  useEffect(() => {
    if (bootstrap === "app") refreshConversations();
  }, [bootstrap, refreshConversations]);

  const handleAuthed = async (session) => {
    await saveSession(session);
    setToken(session.token);
    setUser(session.user);
    setBootstrap("app");
  };

  const handleLogout = async () => {
    await clearSession();
    setToken(null);
    setUser(null);
    setConversations([]);
    setBootstrap("auth");
  };

  const subscribe = (fn) => {
    listenersRef.current.add(fn);
    return () => listenersRef.current.delete(fn);
  };

  const sendTyping = (convId, active) => {
    try {
      wsRef.current?.send(JSON.stringify({ type: "typing", conversation_id: convId, active }));
    } catch {
      /* noop */
    }
  };

  if (bootstrap === "loading") {
    return (
      <View style={{ flex: 1, backgroundColor: "#09090B", justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color="#F5A524" />
      </View>
    );
  }

  const ctxValue = {
    user,
    conversations,
    presence,
    subscribe,
    sendTyping,
    refreshConversations,
    logout: handleLogout,
    setConversations,
  };

  return (
    <AppContext.Provider value={ctxValue}>
      <NavigationContainer theme={XenonTheme} linking={linking}>
        <StatusBar style="light" backgroundColor="#09090B" />
        <Stack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: "#09090B" },
            headerTintColor: "#FAFAFA",
            headerShadowVisible: false,
            contentStyle: { backgroundColor: "#09090B" },
            headerTitleStyle: { fontWeight: "600" },
          }}
        >
          {bootstrap !== "app" ? (
            <Stack.Screen name="Auth" options={{ headerShown: false }}>
              {(props) => <AuthScreen {...props} onAuthed={handleAuthed} />}
            </Stack.Screen>
          ) : (
            <>
              <Stack.Screen name="ChatList" options={{ title: "Xenon" }} component={ChatListScreen} />
              <Stack.Screen name="Chat" options={{ title: "" }} component={ChatScreen} />
              <Stack.Screen name="Profile" options={{ title: "Profile" }} component={ProfileScreen} />
              <Stack.Screen name="AddContact" options={{ title: "Add contact" }} component={AddContactScreen} />
              <Stack.Screen name="QRScan" options={{ title: "Scan QR" }} component={QRScanScreen} />
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>
    </AppContext.Provider>
  );
}
