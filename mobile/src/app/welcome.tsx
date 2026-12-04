import { router } from "expo-router";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useState } from "react";

import { useSession } from "../auth/SessionContext";

export default function WelcomeScreen() {
  const { chooseRole, signInClient } = useSession();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn() {
    if (!phone.trim() || !password) { Alert.alert("Заполните поля", "Введите номер телефона и пароль."); return; }
    setBusy(true);
    try { await signInClient(phone.trim(), password); router.replace("/"); }
    catch (error) { Alert.alert("Не удалось войти", error instanceof Error ? error.message : "Проверьте соединение с сервером."); }
    finally { setBusy(false); }
  }

  async function selectRole(role: "client" | "admin") {
    try {
      await chooseRole(role);
      router.replace(role === "client" ? "/" : "/admin-login");
    } catch {
      Alert.alert("Не удалось сохранить выбор", "Проверьте доступ к защищённому хранилищу и попробуйте ещё раз.");
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.content}>
        <Text style={styles.title}>Добро пожаловать</Text>
        <Text style={styles.subtitle}>Вход клиента</Text>
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="Номер телефона" keyboardType="phone-pad" />
        <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Пароль" secureTextEntry onSubmitEditing={() => void signIn()} />
        <Pressable style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]} onPress={() => void signIn()} disabled={busy}>
          <Text style={styles.primaryText}>{busy ? "Вход…" : "Войти"}</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          onPress={() => void selectRole("admin")}
        >
          <Text style={styles.secondaryText}>Администратор</Text>
          <Text style={styles.secondaryHint}>Вход для управления складом</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", backgroundColor: "#f2f2f4", padding: 24 },
  content: { gap: 14 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#ddd", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  title: { color: "#222", fontSize: 28, fontWeight: "700", textAlign: "center" },
  subtitle: { color: "#666", fontSize: 16, textAlign: "center", marginBottom: 14 },
  primaryButton: { backgroundColor: "#6a3df0", borderRadius: 14, padding: 18 },
  primaryText: { color: "#fff", fontSize: 18, fontWeight: "700", textAlign: "center" },
  buttonHint: { color: "#e6dcff", textAlign: "center", marginTop: 4 },
  secondaryButton: { backgroundColor: "#fff", borderRadius: 14, padding: 18, borderWidth: 1, borderColor: "#ddd" },
  secondaryText: { color: "#333", fontSize: 18, fontWeight: "700", textAlign: "center" },
  secondaryHint: { color: "#777", textAlign: "center", marginTop: 4 },
  pressed: { opacity: 0.75 },
});
