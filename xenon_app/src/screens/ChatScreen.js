import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  View, Text, FlatList, TextInput, Pressable, StyleSheet,
  KeyboardAvoidingView, Platform, Alert,
} from "react-native";
import { apiFetch } from "../lib/api";
import { AppContext } from "../../App";
import { avatarColor } from "../lib/utils";
import Avatar from "../components/Avatar";

export default function ChatScreen({ route, navigation }) {
  const { conversation } = route.params;
  const { user, subscribe, sendTyping, presence } = useContext(AppContext);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [typingFrom, setTypingFrom] = useState({});
  const listRef = useRef(null);
  const typingTimer = useRef(null);
  const isTyping = useRef(false);

  const displayName =
    conversation.type === "group"
      ? conversation.name
      : conversation.members.find((m) => m.id !== user.id)?.username || "Chat";
  const peer = conversation.members.find((m) => m.id !== user.id);
  const isOnline = peer && presence[peer.id] === "online";

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Avatar name={displayName} color={peer?.avatar_color || avatarColor(displayName)} size={30} />
          <View style={{ marginLeft: 10 }}>
            <Text style={{ color: "#FAFAFA", fontSize: 15, fontWeight: "600" }}>{displayName}</Text>
            {peer && (
              <Text style={{ color: isOnline ? "#34D399" : "#52525B", fontSize: 11, marginTop: 1 }}>
                {isOnline ? "Online" : "Offline"} · {peer.pin}
              </Text>
            )}
          </View>
        </View>
      ),
    });
  }, [navigation, displayName, isOnline, peer]);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch(`/conversations/${conversation.id}/messages`);
      setMessages(data);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 80);
      apiFetch(`/conversations/${conversation.id}/read`, { method: "POST" }).catch(() => {});
    } catch {/* noop */}
  }, [conversation.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const unsub = subscribe((evt) => {
      if (evt.conversation_id !== conversation.id) return;
      if (evt.type === "message.new") {
        setMessages((prev) => (prev.find((m) => m.id === evt.message.id) ? prev : [...prev, evt.message]));
        setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
        if (evt.message.sender_id !== user.id)
          apiFetch(`/conversations/${conversation.id}/read`, { method: "POST" }).catch(() => {});
      } else if (evt.type === "message.read") {
        setMessages((prev) =>
          prev.map((m) =>
            m.read_by?.includes(evt.reader_id) ? m : { ...m, read_by: [...(m.read_by || []), evt.reader_id] }
          )
        );
      } else if (evt.type === "typing") {
        setTypingFrom((prev) => {
          const next = { ...prev };
          if (evt.active) next[evt.user_id] = Date.now();
          else delete next[evt.user_id];
          return next;
        });
      }
    });
    return unsub;
  }, [conversation.id, user.id, subscribe]);

  const signalTyping = () => {
    if (!isTyping.current) {
      isTyping.current = true;
      sendTyping(conversation.id, true);
    }
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      isTyping.current = false;
      sendTyping(conversation.id, false);
    }, 1500);
  };

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setSending(true);
    try {
      const encrypted_keys = {};
      for (const m of conversation.members) encrypted_keys[m.id] = "MOBILE_PLACEHOLDER";
      // btoa doesn't exist in React Native — use Buffer-less encode
      const ciphertext = base64EncodeUnicode(t);
      const iv = base64EncodeUnicode("mobile-iv-12");
      const msg = await apiFetch(`/conversations/${conversation.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ ciphertext, iv, encrypted_keys, kind: "text" }),
      });
      setMessages((prev) => (prev.find((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setText("");
      if (isTyping.current) {
        isTyping.current = false;
        sendTyping(conversation.id, false);
      }
    } catch (e) {
      Alert.alert("Send failed", String(e.message || e));
    } finally {
      setSending(false);
    }
  };

  const decode = (m) => {
    try { return base64DecodeUnicode(m.ciphertext || ""); }
    catch { return "[encrypted]"; }
  };

  const activeTypingIds = Object.keys(typingFrom).filter((id) => id !== user.id);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: "#09090B" }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 12, paddingBottom: 16 }}
        renderItem={({ item, index }) => {
          const isMe = item.sender_id === user.id;
          const prev = messages[index - 1];
          const showName = conversation.type === "group" && !isMe && (!prev || prev.sender_id !== item.sender_id);
          const sender = conversation.members.find((m) => m.id === item.sender_id);
          const readByOthers = (item.read_by || []).filter((id) => id !== item.sender_id);
          const receipt = readByOthers.length > 0 ? "✓✓" : "✓";
          return (
            <View style={[s.bubbleRow, isMe && { justifyContent: "flex-end" }]}>
              <View style={{ maxWidth: "82%" }}>
                {showName && (
                  <Text style={{ color: "#52525B", fontSize: 11, marginLeft: 10, marginBottom: 2 }}>
                    {sender?.username}
                  </Text>
                )}
                <View style={[s.bubble, isMe ? s.me : s.them]}>
                  <Text style={isMe ? s.meText : s.themText}>{decode(item)}</Text>
                  <Text style={isMe ? s.meMeta : s.themMeta}>
                    {new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}
                    {isMe && <Text>{"  "}{receipt}</Text>}
                  </Text>
                </View>
              </View>
            </View>
          );
        }}
      />

      {activeTypingIds.length > 0 && (
        <Text style={s.typingText}>
          {activeTypingIds
            .map((id) => conversation.members.find((m) => m.id === id)?.username || "Someone")
            .join(", ")} is typing…
        </Text>
      )}

      <View style={s.composer}>
        <TextInput
          value={text}
          onChangeText={(t) => { setText(t); signalTyping(); }}
          placeholder="Type a message"
          placeholderTextColor="#52525B"
          style={s.input}
          multiline
        />
        <Pressable
          onPress={send}
          disabled={!text.trim() || sending}
          style={[s.sendBtn, { opacity: !text.trim() || sending ? 0.5 : 1 }]}
        >
          <Text style={{ color: "#000", fontWeight: "700" }}>Send</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

// Minimal UTF-8 safe base64 for React Native (no btoa/atob).
function base64EncodeUnicode(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) { bytes.push(0xc0 | (c >> 6)); bytes.push(0x80 | (c & 0x3f)); }
    else { bytes.push(0xe0 | (c >> 12)); bytes.push(0x80 | ((c >> 6) & 0x3f)); bytes.push(0x80 | (c & 0x3f)); }
  }
  return bytesToBase64(bytes);
}
function base64DecodeUnicode(b64) {
  const bytes = base64ToBytes(b64);
  let out = "", i = 0;
  while (i < bytes.length) {
    const b1 = bytes[i++];
    if (b1 < 0x80) out += String.fromCharCode(b1);
    else if (b1 < 0xe0) { out += String.fromCharCode(((b1 & 0x1f) << 6) | (bytes[i++] & 0x3f)); }
    else { out += String.fromCharCode(((b1 & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)); }
  }
  return out;
}
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function bytesToBase64(bytes) {
  let out = "", i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  if (i < bytes.length) {
    const n = bytes[i] << 16 | ((bytes[i + 1] || 0) << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=";
    out += "=";
  }
  return out;
}
function base64ToBytes(b64) {
  const lookup = {};
  for (let i = 0; i < B64.length; i++) lookup[B64[i]] = i;
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, "");
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const n = (lookup[clean[i]] << 18) | (lookup[clean[i + 1]] << 12) | ((lookup[clean[i + 2]] || 0) << 6) | (lookup[clean[i + 3]] || 0);
    bytes.push((n >> 16) & 255);
    if (clean[i + 2] && clean[i + 2] !== "=") bytes.push((n >> 8) & 255);
    if (clean[i + 3] && clean[i + 3] !== "=") bytes.push(n & 255);
  }
  return bytes;
}

const s = StyleSheet.create({
  bubbleRow: { flexDirection: "row", marginVertical: 3 },
  bubble: { padding: 10, borderRadius: 16 },
  me: { backgroundColor: "#F5A524", borderTopRightRadius: 4 },
  them: { backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderTopLeftRadius: 4 },
  meText: { color: "#09090B", fontSize: 15 },
  themText: { color: "#FAFAFA", fontSize: 15 },
  meMeta: { color: "rgba(0,0,0,0.55)", fontSize: 10, marginTop: 4, textAlign: "right" },
  themMeta: { color: "#52525B", fontSize: 10, marginTop: 4, textAlign: "right" },
  typingText: { color: "#52525B", fontSize: 11, paddingHorizontal: 18, paddingBottom: 4 },
  composer: { flexDirection: "row", alignItems: "flex-end", padding: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.05)", backgroundColor: "#09090B" },
  input: { flex: 1, backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, color: "#FAFAFA", minHeight: 40, maxHeight: 120, marginRight: 8 },
  sendBtn: { backgroundColor: "#F5A524", borderRadius: 20, paddingHorizontal: 18, height: 40, alignItems: "center", justifyContent: "center" },
});
