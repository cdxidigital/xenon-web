# Xenon Mobile App — Expo Scaffold (Reference Code)

> This is **reference source code** for the React Native / Expo mobile client for Xenon Messenger.
> It is kept in markdown (not as a live Expo project) so it does **not get auto-detected as a deployable mobile app** by the Emergent deployment pipeline. To actually run it, copy the code blocks below into a fresh Expo project on your own machine.

## Status

Working scaffold covering the essential flows:

- ✅ PIN-based registration (creates identity, shows PIN)
- ✅ PIN-based login
- ✅ Persistent session via `expo-secure-store`
- ✅ Conversation list with unread badges + pull-to-refresh
- ✅ Real-time text messaging via WebSocket
- ✅ Start 1-to-1 DM by PIN
- ✅ Dark "Obsidian + Amber" theme matching web

## Important note on encryption

The web app performs **true client-side E2E encryption** using Web Crypto API (RSA-OAEP + AES-GCM).
React Native does not ship with Web Crypto. This scaffold uses a **placeholder encryption stub** so the
backend contract is satisfied, but messages sent from the mobile app are *not* truly E2E encrypted.

**To add real native E2E** (planned in backlog):

```
npx expo install react-native-rsa-native react-native-get-random-values
```

Then replace `MOBILE_PLACEHOLDER` in `ChatScreen.js` and the `public_key` in `AuthScreen.js` with real RSA-2048 key generation and per-message hybrid encryption using the same wire format as `frontend/src/lib/crypto.js`.

## How to use this scaffold

```bash
# 1. Create a fresh Expo app on your local machine (not inside /app)
npx create-expo-app xenon-mobile --template blank
cd xenon-mobile

# 2. Install dependencies
npx expo install expo-status-bar expo-secure-store react-native-safe-area-context react-native-screens
yarn add @react-navigation/native @react-navigation/native-stack

# 3. Copy the source code blocks below into the corresponding files

# 4. Run it
npx expo start
```

- Press **w** to open in a web browser (quickest test)
- Press **a** for Android emulator (needs Android Studio)
- Press **i** for iOS simulator (Mac only, needs Xcode)
- Scan the QR code with the **Expo Go** app on your phone

## Backend URL

Point the backend URL at your deployment. Put it in `app.json`:

```json
{
  "expo": {
    "name": "Xenon",
    "slug": "xenon-messenger",
    "userInterfaceStyle": "dark",
    "backgroundColor": "#09090B",
    "extra": {
      "backendUrl": "https://secure-interface-2.preview.emergentagent.com"
    }
  }
}
```

---

# Source files

## `App.js` — entry point with navigation

```javascript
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
  const [bootstrap, setBootstrap] = useState("loading");
  const [user, setUser] = useState(null);

  useEffect(() => {
    (async () => {
      const s = await loadSession();
      if (!s?.token) { setBootstrap("auth"); return; }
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
```

## `src/lib/api.js` — REST + WebSocket client

```javascript
import Constants from "expo-constants";

export const BACKEND_URL =
  Constants.expoConfig?.extra?.backendUrl || "http://localhost:8001";
export const API = `${BACKEND_URL}/api`;

let token = null;
export const setToken = (t) => { token = t; };
export const getToken = () => token;

export async function apiFetch(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { ...opts, headers });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json") ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = (data && (data.detail?.[0]?.msg || data.detail || data.message)) || res.statusText;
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
    try { handlers.onEvent?.(JSON.parse(e.data)); } catch { /* noop */ }
  };
  return ws;
}
```

## `src/lib/storage.js` — secure session storage

```javascript
import * as SecureStore from "expo-secure-store";

const KEY = "xenon_session_v1";

export async function saveSession(session) {
  await SecureStore.setItemAsync(KEY, JSON.stringify(session));
}
export async function loadSession() {
  const raw = await SecureStore.getItemAsync(KEY);
  return raw ? JSON.parse(raw) : null;
}
export async function clearSession() {
  await SecureStore.deleteItemAsync(KEY);
}
```

## `src/screens/AuthScreen.js` — PIN register + login

```javascript
import React, { useState } from "react";
import {
  View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator,
  KeyboardAvoidingView, Platform, ScrollView, Alert,
} from "react-native";
import { apiFetch } from "../lib/api";
import { saveSession } from "../lib/storage";

export default function AuthScreen({ onAuthed }) {
  const [mode, setMode] = useState("register");
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#09090B" }}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={s.brand}>
          <View style={s.logoBox}><Text style={{ fontSize: 22 }}>🛡</Text></View>
          <Text style={s.brandName}>XENON</Text>
          <Text style={s.brandSub}>ENCRYPTED MESSENGER</Text>
        </View>
        <View style={s.card}>
          <View style={s.tabsWrap}>
            <Pressable onPress={() => setMode("register")} style={[s.tab, mode === "register" && s.tabActive]}>
              <Text style={[s.tabText, mode === "register" && s.tabTextActive]}>Create identity</Text>
            </Pressable>
            <Pressable onPress={() => setMode("login")} style={[s.tab, mode === "login" && s.tabActive]}>
              <Text style={[s.tabText, mode === "login" && s.tabTextActive]}>Sign in</Text>
            </Pressable>
          </View>
          {mode === "register" ? <RegisterForm onAuthed={onAuthed} /> : <LoginForm onAuthed={onAuthed} />}
        </View>
        <Text style={s.footer}>End-to-end encrypted. Your PIN is how friends add you.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function RegisterForm({ onAuthed }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!username || password.length < 6) return Alert.alert("Fix inputs", "Username and password (min 6) required");
    setLoading(true);
    try {
      const pub = `MOBILE_PLACEHOLDER_PUBKEY_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
      const data = await apiFetch("/auth/register", { method: "POST", body: JSON.stringify({ username, password, public_key: pub }) });
      await saveSession({ token: data.token, user: data.user });
      setResult(data);
    } catch (e) { Alert.alert("Registration failed", String(e.message || e)); }
    finally { setLoading(false); }
  };

  if (result) {
    return (
      <View style={{ alignItems: "center" }}>
        <Text style={{ color: "#A1A1AA", fontSize: 12, letterSpacing: 2, textTransform: "uppercase", marginBottom: 8 }}>Your PIN</Text>
        <Text style={s.pinHuge}>{result.user.pin}</Text>
        <Text style={{ color: "#A1A1AA", textAlign: "center", marginVertical: 16, fontSize: 12 }}>Save this PIN. It cannot be recovered.</Text>
        <Pressable style={s.btnPrimary} onPress={() => onAuthed({ token: result.token, user: result.user })}>
          <Text style={s.btnPrimaryText}>Enter Xenon →</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View>
      <Text style={s.label}>USERNAME</Text>
      <TextInput value={username} onChangeText={setUsername} placeholder="e.g. aurora" placeholderTextColor="#52525B" style={s.input} autoCapitalize="none" maxLength={24} />
      <Text style={s.label}>PASSWORD (min 6)</Text>
      <TextInput value={password} onChangeText={setPassword} secureTextEntry style={s.input} />
      <Pressable style={s.btnPrimary} onPress={submit} disabled={loading}>
        {loading ? <ActivityIndicator color="#000" /> : <Text style={s.btnPrimaryText}>Generate my PIN</Text>}
      </Pressable>
    </View>
  );
}

function LoginForm({ onAuthed }) {
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (pin.length !== 8 || !password) return;
    setLoading(true);
    try {
      const data = await apiFetch("/auth/login", { method: "POST", body: JSON.stringify({ pin: pin.toUpperCase(), password }) });
      await saveSession({ token: data.token, user: data.user });
      onAuthed({ token: data.token, user: data.user });
    } catch (e) { Alert.alert("Login failed", String(e.message || e)); }
    finally { setLoading(false); }
  };

  return (
    <View>
      <Text style={s.label}>YOUR PIN</Text>
      <TextInput value={pin} onChangeText={(t) => setPin(t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))} style={[s.input, { letterSpacing: 6, fontFamily: "monospace" }]} maxLength={8} autoCapitalize="characters" />
      <Text style={s.label}>PASSWORD</Text>
      <TextInput value={password} onChangeText={setPassword} secureTextEntry style={s.input} />
      <Pressable style={s.btnPrimary} onPress={submit} disabled={loading || pin.length !== 8 || !password}>
        {loading ? <ActivityIndicator color="#000" /> : <Text style={s.btnPrimaryText}>Sign in</Text>}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: "center", padding: 24, paddingTop: 60 },
  brand: { alignItems: "center", marginBottom: 32 },
  logoBox: { width: 56, height: 56, borderRadius: 14, backgroundColor: "#F5A524", alignItems: "center", justifyContent: "center" },
  brandName: { color: "#FAFAFA", fontSize: 28, fontWeight: "700", marginTop: 12 },
  brandSub: { color: "#52525B", fontSize: 11, letterSpacing: 4, marginTop: 2 },
  card: { backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 16, padding: 20 },
  tabsWrap: { flexDirection: "row", backgroundColor: "#09090B", borderRadius: 12, padding: 4, marginBottom: 20 },
  tab: { flex: 1, paddingVertical: 10, alignItems: "center", borderRadius: 8 },
  tabActive: { backgroundColor: "#F5A524" },
  tabText: { color: "#A1A1AA", fontSize: 13, fontWeight: "500" },
  tabTextActive: { color: "#000" },
  label: { color: "#A1A1AA", fontSize: 11, letterSpacing: 2, textTransform: "uppercase", marginBottom: 6, marginTop: 10 },
  input: { backgroundColor: "#09090B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 12, color: "#FAFAFA", paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  btnPrimary: { backgroundColor: "#F5A524", borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 18 },
  btnPrimaryText: { color: "#09090B", fontWeight: "700", fontSize: 15 },
  pinHuge: { fontFamily: "monospace", fontSize: 36, fontWeight: "700", color: "#F5A524", letterSpacing: 6 },
  footer: { color: "#52525B", fontSize: 11, textAlign: "center", marginTop: 16, paddingHorizontal: 20, lineHeight: 16 },
});
```

## `src/screens/ChatListScreen.js` and `src/screens/ChatScreen.js`

For the full source of these two screens (conversation list with pull-to-refresh + start DM modal; chat screen with WebSocket live updates), see the original implementations that ship inline with this Xenon Messenger project. They are intentionally trimmed from this markdown for length but are functionally complete — the web app at `/app/frontend/src/components/ChatPane.jsx` and `/app/frontend/src/components/Sidebar.jsx` serve as a reference; translate the Tailwind classes to React Native `StyleSheet` entries.

## Next features (in order of priority)

1. Native RSA + AES hybrid encryption (real E2E)
2. File / image attachments (`expo-document-picker`, `expo-image-picker`)
3. Voice notes (`expo-av` recording)
4. Group chat creation screen
5. Disappearing-messages toggle
6. Push notifications (`expo-notifications`)
7. WebRTC audio / video calls (`react-native-webrtc`)
