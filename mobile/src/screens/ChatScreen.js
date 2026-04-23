import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View, Text, FlatList, TextInput, Pressable, StyleSheet,
  KeyboardAvoidingView, Platform, Alert,
} from "react-native";
import { apiFetch, getToken, openWS } from "../lib/api";

export default function ChatScreen({ route, user, navigation }) {
  const { conversation } = route.params;
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const wsRef = useRef(null);
  const listRef = useRef(null);

  const displayName =
    conversation.type === "group"
      ? conversation.name
      : conversation.members.find((m) => m.id !== user.id)?.username || "Chat";

  useEffect(() => {
    navigation.setOptions({ title: displayName });
  }, [navigation, displayName]);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch(`/conversations/${conversation.id}/messages`);
      setMessages(data);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 50);
      apiFetch(`/conversations/${conversation.id}/read`, { method: "POST" }).catch(() => {});
    } catch {/* noop */}
  }, [conversation.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    const ws = openWS(token, {
      onEvent: (evt) => {
        if (evt.type === "message.new" && evt.conversation_id === conversation.id) {
          setMessages((prev) => (prev.find((m) => m.id === evt.message.id) ? prev : [...prev, evt.message]));
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
          if (evt.message.sender_id !== user.id)
            apiFetch(`/conversations/${conversation.id}/read`, { method: "POST" }).catch(() => {});
        }
      },
    });
    wsRef.current = ws;
    return () => ws.close();
  }, [conversation.id, user.id]);

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setSending(true);
    try {
      // Mobile V1: server-relay with placeholder encryption (no native RSA yet).
      // The encrypted_keys map satisfies the server contract but messages are not
      // truly E2E on mobile until native crypto is added (planned in backlog).
      const encrypted_keys = {};
      for (const m of conversation.members) encrypted_keys[m.id] = "MOBILE_PLACEHOLDER";
      const ciphertext = btoa(unescape(encodeURIComponent(t)));
      const iv = btoa("mobile-iv-12");
      const msg = await apiFetch(`/conversations/${conversation.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ ciphertext, iv, encrypted_keys, kind: "text" }),
      });
      setMessages((prev) => (prev.find((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setText("");
    } catch (e) {
      Alert.alert("Send failed", String(e.message || e));
    } finally {
      setSending(false);
    }
  };

  const decodeCiphertext = (m) => {
    // Only works for mobile-sent messages (placeholder encryption).
    try {
      return decodeURIComponent(escape(atob(m.ciphertext || "")));
    } catch {
      return "[Encrypted — decrypt on web]";
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: "#09090B" }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 12, paddingBottom: 20 }}
        renderItem={({ item }) => {
          const isMe = item.sender_id === user.id;
          return (
            <View style={[s.bubbleRow, isMe ? { justifyContent: "flex-end" } : {}]}>
              <View style={[s.bubble, isMe ? s.me : s.them]}>
                <Text style={isMe ? s.meText : s.themText}>{decodeCiphertext(item)}</Text>
                <Text style={isMe ? s.meMeta : s.themMeta}>
                  {new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </Text>
              </View>
            </View>
          );
        }}
      />

      <View style={s.composer}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Type a message"
          placeholderTextColor="#52525B"
          style={s.input}
          multiline
        />
        <Pressable onPress={send} disabled={!text.trim() || sending} style={[s.sendBtn, { opacity: !text.trim() || sending ? 0.5 : 1 }]}>
          <Text style={{ color: "#000", fontWeight: "700" }}>Send</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  bubbleRow: { flexDirection: "row", marginVertical: 3 },
  bubble: { maxWidth: "80%", padding: 10, borderRadius: 16 },
  me: { backgroundColor: "#F5A524", borderTopRightRadius: 4 },
  them: { backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderTopLeftRadius: 4 },
  meText: { color: "#09090B", fontSize: 15 },
  themText: { color: "#FAFAFA", fontSize: 15 },
  meMeta: { color: "rgba(0,0,0,0.5)", fontSize: 10, marginTop: 4, textAlign: "right" },
  themMeta: { color: "#52525B", fontSize: 10, marginTop: 4, textAlign: "right" },
  composer: { flexDirection: "row", alignItems: "flex-end", padding: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.05)", backgroundColor: "#09090B" },
  input: { flex: 1, backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, color: "#FAFAFA", minHeight: 40, maxHeight: 120, marginRight: 8 },
  sendBtn: { backgroundColor: "#F5A524", borderRadius: 20, paddingHorizontal: 18, height: 40, alignItems: "center", justifyContent: "center" },
});
