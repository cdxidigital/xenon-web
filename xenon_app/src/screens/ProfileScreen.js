import React, { useContext, useState } from "react";
import { View, Text, Pressable, StyleSheet, Share, Alert, ScrollView } from "react-native";
import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import QRCode from "react-native-qrcode-svg";
import { AppContext } from "../../App";
import Avatar from "../components/Avatar";
import { avatarColor } from "../lib/utils";

export default function ProfileScreen({ navigation }) {
  const { user, logout } = useContext(AppContext);
  const [copied, setCopied] = useState(false);
  const backendUrl = Constants.expoConfig?.extra?.backendUrl || "";
  const shareUrl = `${backendUrl}/?add=${encodeURIComponent(user.pin)}`;

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(user.pin);
    } catch {/* noop */}
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const share = async () => {
    try {
      await Share.share({ message: `Add me on Xenon — my PIN is ${user.pin}\n${shareUrl}` });
    } catch {/* noop */}
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, alignItems: "center" }}>
      <Avatar name={user.username} color={user.avatar_color || avatarColor(user.username)} size={80} />
      <Text style={s.name}>{user.username}</Text>
      <Text style={s.label}>DISPLAY NAME</Text>

      <View style={s.card}>
        <Text style={s.label}>YOUR PIN</Text>
        <Text style={s.pin} selectable>{user.pin}</Text>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          <Pressable style={[s.btn, s.btnSecondary, { flex: 1 }]} onPress={copy}>
            <Text style={s.btnSecondaryText}>{copied ? "Copied" : "Copy PIN"}</Text>
          </Pressable>
          <Pressable style={[s.btn, s.btnPrimary, { flex: 1 }]} onPress={share}>
            <Text style={s.btnPrimaryText}>Share</Text>
          </Pressable>
        </View>
      </View>

      <View style={s.qrCard}>
        <Text style={[s.label, { marginBottom: 14 }]}>SCAN TO ADD ME</Text>
        <View style={s.qrInner}>
          <QRCode value={shareUrl} size={200} ecl="H" backgroundColor="#FFFFFF" color="#09090B" />
        </View>
        <Text style={s.qrCaption}>
          Friend opens Xenon → scans this → DM opens instantly.
        </Text>
      </View>

      <Pressable
        style={[s.btn, s.btnDanger]}
        onPress={() =>
          Alert.alert("Sign out?", "You'll need your PIN and password to come back.", [
            { text: "Cancel", style: "cancel" },
            { text: "Sign out", style: "destructive", onPress: logout },
          ])
        }
      >
        <Text style={s.btnDangerText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  name: { color: "#FAFAFA", fontSize: 20, fontWeight: "600", marginTop: 12 },
  label: { color: "#A1A1AA", fontSize: 10, letterSpacing: 3, textTransform: "uppercase", marginTop: 4 },
  card: { width: "100%", backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 16, padding: 18, marginTop: 24 },
  pin: { color: "#F5A524", fontFamily: "monospace", fontSize: 28, fontWeight: "700", letterSpacing: 6, marginTop: 10 },
  btn: { borderRadius: 12, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  btnPrimary: { backgroundColor: "#F5A524" },
  btnPrimaryText: { color: "#09090B", fontWeight: "700" },
  btnSecondary: { backgroundColor: "#27272A", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  btnSecondaryText: { color: "#FAFAFA", fontWeight: "600" },
  btnDanger: { width: "100%", marginTop: 20, backgroundColor: "transparent", borderWidth: 1, borderColor: "rgba(248,113,113,0.4)" },
  btnDangerText: { color: "#F87171", fontWeight: "600" },
  qrCard: { width: "100%", backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 16, padding: 18, marginTop: 14, alignItems: "center" },
  qrInner: { backgroundColor: "#FFFFFF", padding: 12, borderRadius: 12 },
  qrCaption: { color: "#71717A", fontSize: 11, textAlign: "center", marginTop: 14, lineHeight: 16 },
});
