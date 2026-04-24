import React from "react";
import { View, Text, StyleSheet } from "react-native";

export default function Avatar({ name, color, size = 40 }) {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: size / 2, backgroundColor: color || "#F5A524" }]}>
      <Text style={[styles.text, { fontSize: size * 0.42 }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center" },
  text: { color: "#09090B", fontWeight: "700" },
});
