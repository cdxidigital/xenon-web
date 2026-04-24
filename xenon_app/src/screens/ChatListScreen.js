import React, { useContext, useEffect, useLayoutEffect } from "react";
import { View, Text, FlatList, Pressable, StyleSheet, RefreshControl } from "react-native";
import { AppContext } from "../../App";
import { avatarColor, fmtTime } from "../lib/utils";
import Avatar from "../components/Avatar";

export default function ChatListScreen({ navigation }) {
  const { user, conversations, refreshConversations, presence } = useContext(AppContext);
  const [refreshing, setRefreshing] = React.useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable onPress={() => navigation.navigate("AddContact")} style={{ marginRight: 16 }}>
          <Text style={{ color: "#F5A524", fontSize: 15, fontWeight: "600" }}>+ New</Text>
        </Pressable>
      ),
      headerLeft: () => (
        <Pressable onPress={() => navigation.navigate("Profile")} style={{ marginLeft: 10 }}>
          <Avatar name={user.username} color={user.avatar_color || avatarColor(user.username)} size={34} />
        </Pressable>
      ),
    });
  }, [navigation, user]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshConversations();
    setRefreshing(false);
  };

  const displayName = (c) =>
    c.type === "group" ? c.name : c.members.find((m) => m.id !== user.id)?.username || "Unknown";

  const peer = (c) => c.members.find((m) => m.id !== user.id);

  return (
    <View style={{ flex: 1, backgroundColor: "#09090B" }}>
      <View style={s.header}>
        <Text style={s.pin}>{user.pin}</Text>
        <Text style={s.hello}>Hey, {user.username}</Text>
      </View>
      <FlatList
        data={conversations}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 20 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#F5A524" />}
        ListEmptyComponent={
          <View style={{ alignItems: "center", marginTop: 80, paddingHorizontal: 40 }}>
            <Text style={{ color: "#52525B", textAlign: "center", fontSize: 14, lineHeight: 22 }}>
              No conversations yet.{"\n"}
              Tap <Text style={{ color: "#F5A524", fontWeight: "600" }}>+ New</Text> to add a friend by their PIN.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const p = peer(item);
          const isOnline = p && presence[p.id] === "online";
          const last = item.last_message_preview;
          const preview = last
            ? last.sender_id === user.id
              ? "You: new message"
              : `Encrypted ${last.kind}`
            : "No messages yet";
          return (
            <Pressable
              style={s.row}
              onPress={() => navigation.navigate("Chat", { conversation: item })}
            >
              <View>
                <Avatar
                  name={displayName(item)}
                  color={p?.avatar_color || avatarColor(displayName(item))}
                  size={46}
                />
                {p && (
                  <View style={[s.presenceDot, { backgroundColor: isOnline ? "#34D399" : "#3F3F46" }]} />
                )}
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <Text style={s.name}>{displayName(item)}</Text>
                  <View style={{ flex: 1 }} />
                  <Text style={s.time}>{fmtTime(item.last_message_at)}</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
                  <Text style={s.preview} numberOfLines={1}>{preview}</Text>
                  {item.unread_count > 0 && (
                    <View style={s.badge}>
                      <Text style={s.badgeText}>{item.unread_count}</Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)" },
  pin: { color: "#F5A524", fontFamily: "monospace", fontSize: 12, letterSpacing: 4 },
  hello: { color: "#FAFAFA", fontSize: 22, fontWeight: "600", marginTop: 2, letterSpacing: -0.4 },
  row: { flexDirection: "row", alignItems: "center", padding: 10, borderRadius: 14, marginVertical: 1 },
  name: { color: "#FAFAFA", fontSize: 15, fontWeight: "600" },
  time: { color: "#52525B", fontSize: 11 },
  preview: { color: "#71717A", fontSize: 13, flex: 1 },
  badge: { marginLeft: 8, backgroundColor: "#F5A524", minWidth: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: "#09090B", fontWeight: "700", fontSize: 11 },
  presenceDot: { position: "absolute", bottom: 0, right: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: "#09090B" },
});
