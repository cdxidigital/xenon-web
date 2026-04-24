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
