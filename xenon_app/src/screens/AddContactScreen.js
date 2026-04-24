import React, { useContext, useState } from "react";
import {
  View, Text, TextInput, Pressable, StyleSheet, Alert, ActivityIndicator,
  KeyboardAvoidingView, Platform,
} from "react-native";
import { apiFetch } from "../lib/api";
import { AppContext } from "../../App";

export default function AddContactScreen({ navigation }) {
  const { refreshConversations } = useContext(AppContext);
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);

  const start = async (targetPin) => {
    const clean = (targetPin || "").toUpperCase().trim();
    if (clean.length !== 8) {
      Alert.alert("Invalid PIN", "PIN must be 8 characters");
      return;
    }
    setLoading(true);
    try {
      const dm = await apiFetch("/conversations/dm", {
        method: "POST",
        body: JSON.stringify({ pin: clean }),
      });
      await refreshConversations();
      navigation.replace("Chat", { conversation: dm });
    } catch (e) {
      Alert.alert("Failed", String(e.message || e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, padding: 20 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Text style={s.title}>Start a chat</Text>
      <Text style={s.sub}>Enter a friend&apos;s 8-character Xenon PIN — or scan their QR.</Text>

      <Text style={s.label}>THEIR PIN</Text>
      <TextInput
        value={pin}
        onChangeText={(t) => setPin(t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
        placeholder="XXXXXXXX"
        placeholderTextColor="#52525B"
        style={s.input}
        maxLength={8}
        autoCapitalize="characters"
        autoFocus
      />

      <Pressable
        style={[s.btn, s.btnPrimary, { opacity: pin.length !== 8 || loading ? 0.5 : 1 }]}
        onPress={() => start(pin)}
        disabled={pin.length !== 8 || loading}
      >
        {loading ? <ActivityIndicator color="#000" /> : <Text style={s.btnPrimaryText}>Start chat</Text>}
      </Pressable>

      <View style={s.divider}>
        <View style={s.line} />
        <Text style={s.dividerText}>OR</Text>
        <View style={s.line} />
      </View>

      <Pressable
        style={[s.btn, s.btnSecondary]}
        onPress={() =>
          navigation.navigate("QRScan", {
            onPin: (p) => start(p),
          })
        }
      >
        <Text style={s.btnSecondaryText}>📷  Scan a QR code</Text>
      </Pressable>

      <Text style={s.tip}>
        Adding a contact is mutual — they&apos;ll see you in their contacts too.
      </Text>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  title: { color: "#FAFAFA", fontSize: 26, fontWeight: "700", letterSpacing: -0.4 },
  sub: { color: "#A1A1AA", fontSize: 14, lineHeight: 20, marginTop: 6 },
  label: { color: "#A1A1AA", fontSize: 11, letterSpacing: 2, textTransform: "uppercase", marginTop: 28, marginBottom: 8 },
  input: { backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 12, color: "#FAFAFA", paddingHorizontal: 16, paddingVertical: 14, fontSize: 20, letterSpacing: 6, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: "center", justifyContent: "center", marginTop: 18 },
  btnPrimary: { backgroundColor: "#F5A524" },
  btnPrimaryText: { color: "#09090B", fontWeight: "700", fontSize: 15 },
  btnSecondary: { backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  btnSecondaryText: { color: "#FAFAFA", fontWeight: "600", fontSize: 15 },
  divider: { flexDirection: "row", alignItems: "center", marginVertical: 18 },
  line: { flex: 1, height: 1, backgroundColor: "rgba(255,255,255,0.08)" },
  dividerText: { color: "#52525B", fontSize: 11, marginHorizontal: 12, letterSpacing: 2 },
  tip: { color: "#52525B", fontSize: 12, textAlign: "center", marginTop: 24, paddingHorizontal: 20, lineHeight: 18 },
});
