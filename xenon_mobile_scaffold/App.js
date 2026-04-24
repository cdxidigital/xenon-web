import React, { useEffect, useState } from "react";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";

import AuthScreen from "./src/screens/AuthScreen";
import ChatListScreen from "./src/screens/ChatListScreen";
import ChatScreen from "./src/screens/ChatScreen";
import { setToken, apiFetch } from "./src/lib/api";
import { loadSession, clearSession } from "./src/lib/storage";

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

export default function App() {
  const [bootstrap, setBootstrap] = useState("loading"); // loading | auth | app
  const [user, setUser] = useState(null);

  useEffect(() => {
    (async () => {
      const s = await loadSession();
      if (!s?.token) {
        setBootstrap("auth");
        return;
      }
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

  const handleAuthed = (session) => {
    setToken(session.token);
    setUser(session.user);
    setBootstrap("app");
  };

  const handleLogout = async () => {
    await clearSession();
    setToken(null);
    setUser(null);
    setBootstrap("auth");
  };

  if (bootstrap === "loading") {
    return (
      <View style={{ flex: 1, backgroundColor: "#09090B", justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color="#F5A524" />
      </View>
    );
  }

  return (
    <NavigationContainer theme={XenonTheme}>
      <StatusBar style="light" backgroundColor="#09090B" />
      <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: "#09090B" }, headerTintColor: "#FAFAFA", contentStyle: { backgroundColor: "#09090B" } }}>
        {bootstrap !== "app" ? (
          <Stack.Screen name="Auth" options={{ headerShown: false }}>
            {(props) => <AuthScreen {...props} onAuthed={handleAuthed} />}
          </Stack.Screen>
        ) : (
          <>
            <Stack.Screen name="ChatList" options={{ title: "Xenon" }}>
              {(props) => <ChatListScreen {...props} user={user} onLogout={handleLogout} />}
            </Stack.Screen>
            <Stack.Screen name="Chat" options={{ title: "" }}>
              {(props) => <ChatScreen {...props} user={user} />}
            </Stack.Screen>
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
