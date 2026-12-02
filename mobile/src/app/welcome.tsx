import { router } from "expo-router";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { useSession } from "../auth/SessionContext";

export default function WelcomeScreen() {
  const { chooseRole } = useSession();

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
        <Text style={styles.subtitle}>Выберите режим работы</Text>
        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          onPress={() => void selectRole("client")}
        >
          <Text style={styles.primaryText}>Клиент</Text>
          <Text style={styles.buttonHint}>Каталог и корзина</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          onPress={() => void selectRole("admin")}
        >
          <Text style={styles.secondaryText}>Администратор</Text>
          <Text style={styles.secondaryHint}>Вход для управления товарами</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", backgroundColor: "#f2f2f4", padding: 24 },
  content: { gap: 14 },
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
