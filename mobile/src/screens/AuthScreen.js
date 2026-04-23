import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from "react-native";
import { apiFetch } from "../lib/api";
import { saveSession } from "../lib/storage";

export default function AuthScreen({ onAuthed }) {
  const [mode, setMode] = useState("register"); // register | login
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: "#09090B" }}
    >
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={s.brand}>
          <View style={s.logoBox}>
            <Text style={{ fontSize: 22 }}>🛡</Text>
          </View>
          <Text style={s.brandName}>XENON</Text>
          <Text style={s.brandSub}>ENCRYPTED MESSENGER</Text>
        </View>

        <View style={s.card}>
          <View style={s.tabsWrap}>
            <Pressable
              onPress={() => setMode("register")}
              style={[s.tab, mode === "register" && s.tabActive]}
            >
              <Text style={[s.tabText, mode === "register" && s.tabTextActive]}>
                Create identity
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setMode("login")}
              style={[s.tab, mode === "login" && s.tabActive]}
            >
              <Text style={[s.tabText, mode === "login" && s.tabTextActive]}>
                Sign in
              </Text>
            </Pressable>
          </View>

          {mode === "register" ? (
            <RegisterForm onAuthed={onAuthed} />
          ) : (
            <LoginForm onAuthed={onAuthed} />
          )}
        </View>

        <Text style={s.footer}>
          End-to-end encrypted. Your PIN is how friends add you.
        </Text>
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
    if (!username || password.length < 6)
      return Alert.alert("Fix inputs", "Username and password (min 6) required");
    setLoading(true);
    try {
      // Mobile V1: use a placeholder public_key. Native RSA generation can be added
      // via a library like react-native-rsa-native in the next iteration.
      const pub = `MOBILE_PLACEHOLDER_PUBKEY_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2)}`;
      const data = await apiFetch("/auth/register", {
        method: "POST",
        body: JSON.stringify({ username, password, public_key: pub }),
      });
      await saveSession({ token: data.token, user: data.user });
      setResult(data);
    } catch (e) {
      Alert.alert("Registration failed", String(e.message || e));
    } finally {
      setLoading(false);
    }
  };

  if (result) {
    return (
      <View style={{ alignItems: "center" }}>
        <Text style={{ color: "#A1A1AA", fontSize: 12, letterSpacing: 2, textTransform: "uppercase", marginBottom: 8 }}>
          Your PIN
        </Text>
        <Text style={s.pinHuge}>{result.user.pin}</Text>
        <Text style={{ color: "#A1A1AA", textAlign: "center", marginVertical: 16, fontSize: 12 }}>
          Save this PIN. It cannot be recovered.
        </Text>
        <Pressable
          style={s.btnPrimary}
          onPress={() => onAuthed({ token: result.token, user: result.user })}
        >
          <Text style={s.btnPrimaryText}>Enter Xenon →</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View>
      <Text style={s.label}>USERNAME</Text>
      <TextInput
        value={username}
        onChangeText={setUsername}
        placeholder="e.g. aurora"
        placeholderTextColor="#52525B"
        style={s.input}
        autoCapitalize="none"
        maxLength={24}
      />
      <Text style={s.label}>PASSWORD (min 6)</Text>
      <TextInput
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        style={s.input}
      />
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
      const data = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ pin: pin.toUpperCase(), password }),
      });
      await saveSession({ token: data.token, user: data.user });
      onAuthed({ token: data.token, user: data.user });
    } catch (e) {
      Alert.alert("Login failed", String(e.message || e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View>
      <Text style={s.label}>YOUR PIN</Text>
      <TextInput
        value={pin}
        onChangeText={(t) => setPin(t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
        style={[s.input, { letterSpacing: 6, fontFamily: "monospace" }]}
        maxLength={8}
        autoCapitalize="characters"
      />
      <Text style={s.label}>PASSWORD</Text>
      <TextInput
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        style={s.input}
      />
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
