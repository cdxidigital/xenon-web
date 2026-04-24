import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, Alert, Linking } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { extractPin } from "../lib/utils";

export default function QRScanScreen({ route, navigation }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const firedRef = useRef(false);

  useEffect(() => {
    if (!permission) return;
    if (!permission.granted && permission.canAskAgain) requestPermission();
  }, [permission, requestPermission]);

  const onBarcode = ({ data }) => {
    if (firedRef.current || scanned) return;
    const pin = extractPin(data);
    if (!pin) {
      firedRef.current = true;
      Alert.alert("Not a Xenon QR", "Try scanning a friend's profile QR from inside Xenon.", [
        { text: "Cancel", onPress: () => navigation.goBack() },
        { text: "Scan again", onPress: () => { firedRef.current = false; } },
      ]);
      return;
    }
    firedRef.current = true;
    setScanned(true);
    const cb = route.params?.onPin;
    navigation.goBack();
    if (typeof cb === "function") setTimeout(() => cb(pin), 200);
  };

  if (!permission) {
    return <View style={s.center}><Text style={s.muted}>Requesting camera…</Text></View>;
  }

  if (!permission.granted) {
    return (
      <View style={s.center}>
        <Text style={s.title}>Camera is off</Text>
        <Text style={s.muted}>
          Enable camera access to scan a friend&apos;s Xenon QR.
        </Text>
        <Pressable
          style={s.btnPrimary}
          onPress={async () => {
            const r = await requestPermission();
            if (!r.granted) Linking.openSettings();
          }}
        >
          <Text style={s.btnPrimaryText}>Enable camera</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={scanned ? undefined : onBarcode}
      />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={s.mask} />
        <View style={{ flexDirection: "row" }}>
          <View style={s.mask} />
          <View style={s.frame}>
            <View style={[s.corner, s.tl]} />
            <View style={[s.corner, s.tr]} />
            <View style={[s.corner, s.bl]} />
            <View style={[s.corner, s.br]} />
          </View>
          <View style={s.mask} />
        </View>
        <View style={[s.mask, { flex: 2 }]}>
          <Text style={s.hint}>Aim at your friend&apos;s Xenon QR</Text>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, backgroundColor: "#09090B", alignItems: "center", justifyContent: "center", padding: 24 },
  title: { color: "#FAFAFA", fontSize: 20, fontWeight: "600", marginBottom: 10 },
  muted: { color: "#A1A1AA", fontSize: 13, textAlign: "center", marginBottom: 20 },
  btnPrimary: { backgroundColor: "#F5A524", paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 },
  btnPrimaryText: { color: "#09090B", fontWeight: "700" },
  mask: { flex: 1, backgroundColor: "rgba(9,9,11,0.65)" },
  frame: { width: 260, height: 260, borderRadius: 16, overflow: "hidden" },
  corner: { position: "absolute", width: 32, height: 32, borderColor: "#F5A524" },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 16 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 16 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 16 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 16 },
  hint: { color: "#F5A524", fontSize: 12, letterSpacing: 2, textAlign: "center", marginTop: 24, textTransform: "uppercase" },
});
