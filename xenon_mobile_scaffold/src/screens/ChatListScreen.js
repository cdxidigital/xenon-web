import React, { useCallback, useEffect, useState } from "react";
import {
  View, Text, FlatList, Pressable, StyleSheet, RefreshControl,
  TextInput, Modal, ActivityIndicator, Alert,
} from "react-native";
import { apiFetch } from "../lib/api";

export default function ChatListScreen({ user, onLogout, navigation }) {
  const [convs, setConvs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/conversations");
      setConvs(data);
    } catch {/* noop */}
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const unsub = navigation.addListener("focus", load);
    return unsub;
  }, [load, navigation]);

  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable onPress={() => setShowNew(true)} style={{ marginRight: 14 }}>
          <Text style={{ color: "#F5A524", fontSize: 15, fontWeight: "600" }}>+ New</Text>
        </Pressable>
      ),
      headerLeft: () => (
        <Pressable onPress={onLogout} style={{ marginLeft: 14 }}>
          <Text style={{ color: "#52525B", fontSize: 12 }}>Sign out</Text>
        </Pressable>
      ),
    });
  }, [navigation, onLogout]);

  const startDM = async () => {
    if (newPin.length !== 8) return;
    setStarting(true);
    try {
      const data = await apiFetch("/conversations/dm", {
        method: "POST",
        body: JSON.stringify({ pin: newPin.toUpperCase() }),
      });
      setShowNew(false);
      setNewPin("");
      await load();
      navigation.navigate("Chat", { conversation: data });
    } catch (e) {
      Alert.alert("Failed", String(e.message || e));
    } finally {
      setStarting(false);
    }
  };

  const displayName = (c) =>
    c.type === "group" ? c.name : c.members.find((m) => m.id !== user.id)?.username || "Unknown";

  return (
    <View style={{ flex: 1, backgroundColor: "#09090B" }}>
      <View style={s.header}>
        <View style={[s.avatar, { backgroundColor: user.avatar_color || "#F5A524" }]}>
          <Text style={s.avatarText}>{(user.username || "?").charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={s.name}>{user.username}</Text>
          <Text style={s.pin}>{user.pin}</Text>
        </View>
      </View>

      <FlatList
        data={convs}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: 12 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor="#F5A524" />}
        ListEmptyComponent={
          <View style={{ alignItems: "center", marginTop: 48 }}>
            <Text style={{ color: "#52525B", textAlign: "center" }}>
              No conversations yet.{"\n"}Tap + New to add someone by PIN.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={s.row}
            onPress={() => navigation.navigate("Chat", { conversation: item })}
          >
            <View style={[s.avatar, { backgroundColor: item.members.find(m=>m.id!==user.id)?.avatar_color || "#27272A" }]}>
              <Text style={s.avatarText}>{displayName(item).charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={s.name}>{displayName(item)}</Text>
              <Text style={s.preview} numberOfLines={1}>
                {item.last_message_preview ? `Encrypted ${item.last_message_preview.kind}` : "No messages yet"}
              </Text>
            </View>
            {item.unread_count > 0 && (
              <View style={s.badge}>
                <Text style={s.badgeText}>{item.unread_count}</Text>
              </View>
            )}
          </Pressable>
        )}
      />

      <Modal transparent visible={showNew} animationType="fade" onRequestClose={() => setShowNew(false)}>
        <Pressable style={s.backdrop} onPress={() => setShowNew(false)}>
          <Pressable style={s.modal} onPress={(e) => e.stopPropagation()}>
            <Text style={s.modalTitle}>Start a chat</Text>
            <Text style={{ color: "#A1A1AA", fontSize: 11, letterSpacing: 2, textTransform: "uppercase", marginTop: 10, marginBottom: 6 }}>
              Friend&apos;s PIN
            </Text>
            <TextInput
              value={newPin}
              onChangeText={(t) => setNewPin(t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
              style={s.modalInput}
              placeholder="XXXXXXXX"
              placeholderTextColor="#52525B"
              maxLength={8}
              autoCapitalize="characters"
            />
            <Pressable style={s.modalBtn} onPress={startDM} disabled={newPin.length !== 8 || starting}>
              {starting ? <ActivityIndicator color="#000" /> : <Text style={s.modalBtnText}>Start chat</Text>}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: 16, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)" },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#000", fontWeight: "700", fontSize: 18 },
  name: { color: "#FAFAFA", fontWeight: "600", fontSize: 15 },
  pin: { color: "#F5A524", fontFamily: "monospace", fontSize: 11, letterSpacing: 3, marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: "transparent", borderRadius: 12, marginBottom: 4 },
  preview: { color: "#52525B", fontSize: 12, marginTop: 3 },
  badge: { backgroundColor: "#F5A524", minWidth: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: "#000", fontWeight: "700", fontSize: 11 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", alignItems: "center", padding: 20 },
  modal: { width: "100%", maxWidth: 420, backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 16, padding: 20 },
  modalTitle: { color: "#FAFAFA", fontSize: 17, fontWeight: "600" },
  modalInput: { backgroundColor: "#09090B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 12, color: "#FAFAFA", paddingHorizontal: 14, paddingVertical: 12, letterSpacing: 6, fontFamily: "monospace" },
  modalBtn: { backgroundColor: "#F5A524", borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 14 },
  modalBtnText: { color: "#000", fontWeight: "700" },
});
