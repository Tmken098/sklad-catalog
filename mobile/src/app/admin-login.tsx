import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { useSession } from "../auth/SessionContext";

export default function AdminLoginScreen() {
  const { signIn, signOut } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function backToRoles() {
    try {
      await signOut();
      router.replace("/welcome");
    } catch {
      Alert.alert("Не удалось выйти", "Попробуйте ещё раз.");
    }
  }

  async function submit() {
    if (!username.trim() || !password) {
      Alert.alert("Заполните поля", "Введите логин и пароль администратора.");
      return;
    }
    setBusy(true);
    try {
      await signIn(username.trim(), password);
      router.replace("/");
    } catch (error) {
      Alert.alert("Не удалось войти", error instanceof Error ? error.message : "Проверьте соединение с сервером.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.title}>Вход администратора</Text>
        <TextInput
          style={styles.input}
          value={username}
          onChangeText={setUsername}
          placeholder="Логин"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
          returnKeyType="next"
        />
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          placeholder="Пароль"
          secureTextEntry
          editable={!busy}
          onSubmitEditing={() => void submit()}
          returnKeyType="done"
        />
        <Pressable style={[styles.button, busy && styles.disabled]} onPress={() => void submit()} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Войти</Text>}
        </Pressable>
        <Pressable style={styles.backButton} onPress={() => void backToRoles()}>
          <Text style={styles.backText}>Назад к выбору роли</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", backgroundColor: "#f2f2f4", padding: 20 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 20, gap: 14 },
  title: { fontSize: 22, fontWeight: "700", textAlign: "center", marginBottom: 4 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  button: { backgroundColor: "#6a3df0", borderRadius: 10, minHeight: 48, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  disabled: { opacity: 0.65 },
  backButton: { padding: 8 },
  backText: { color: "#6a3df0", textAlign: "center", fontWeight: "600" },
});
