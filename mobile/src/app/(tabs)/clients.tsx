import { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useSession } from "../../auth/SessionContext";
import {
  ApiError,
  createAdminClient,
  deleteAdminClient,
  fetchAdminClients,
} from "../../api";
import type { Client } from "../../api";

export default function ClientsScreen() {
  const { token, signOut, role } = useSession();
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");

  const load = useCallback(async () => {
    if (!token || role !== "admin") return;
    setRefreshing(true);
    try {
      setClients(await fetchAdminClients(token, search));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        void signOut();
      } else {
        Alert.alert(
          "Ошибка",
          error instanceof Error ? error.message : "Не удалось загрузить клиентов",
        );
      }
    } finally {
      setRefreshing(false);
    }
  }, [token, role, search, signOut]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  async function add() {
    const digits = phone.replace(/\D/g, "");
    if (
      !token
      || !name.trim()
      || !address.trim()
      || !/^\+?[0-9() .-]{7,50}$/.test(phone.trim())
      || digits.length < 7
    ) {
      Alert.alert("Проверьте поля", "Укажите имя, адрес и корректный номер телефона.");
      return;
    }

    try {
      await createAdminClient(token, {
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
      });
      setOpen(false);
      setName("");
      setPhone("");
      setAddress("");
      await load();
    } catch (error) {
      Alert.alert(
        "Не удалось добавить клиента",
        error instanceof Error ? error.message : "Проверьте соединение",
      );
    }
  }

  function remove(client: Client) {
    Alert.alert(
      "Удалить клиента?",
      `Удалить ${client.name}? История заявок останется защищённой.`,
      [
        { text: "Отмена", style: "cancel" },
        {
          text: "Удалить",
          style: "destructive",
          onPress: () => {
            if (!token) return;
            void deleteAdminClient(token, client.id)
              .then(load)
              .catch((error: unknown) => {
                Alert.alert(
                  "Не удалось удалить",
                  error instanceof Error ? error.message : "Ошибка",
                );
              });
          },
        },
      ],
    );
  }

  if (role !== "admin" || !token) return null;

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <TextInput
          style={styles.search}
          placeholder="Имя или телефон"
          value={search}
          onChangeText={setSearch}
        />
        <Pressable
          style={styles.plus}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Добавить клиента"
        >
          <Text style={styles.plusText}>＋</Text>
        </Pressable>
      </View>

      <FlatList
        data={clients}
        keyExtractor={(client) => String(client.id)}
        refreshControl={(
          <RefreshControl refreshing={refreshing} onRefresh={() => void load()} />
        )}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>Клиенты не найдены</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Pressable
              style={styles.client}
              onPress={() => router.push(`/admin/client/${item.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.phone}`}
            >
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.phone}>{item.phone}</Text>
            </Pressable>
            <Pressable onPress={() => remove(item)}>
              <Text style={styles.delete}>Удалить</Text>
            </Pressable>
          </View>
        )}
      />

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.title}>Новый клиент</Text>
            <TextInput style={styles.input} placeholder="Имя" value={name} onChangeText={setName} />
            <TextInput
              style={styles.input}
              placeholder="Номер телефона"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />
            <TextInput
              style={styles.input}
              placeholder="Адрес"
              value={address}
              onChangeText={setAddress}
            />
            <Text style={styles.hint}>
              Первоначальный пароль клиента — его номер телефона.
            </Text>
            <Pressable style={styles.button} onPress={() => void add()}>
              <Text style={styles.buttonText}>Добавить</Text>
            </Pressable>
            <Pressable style={styles.cancel} onPress={() => setOpen(false)}>
              <Text>Отмена</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f2f4" },
  top: { flexDirection: "row", gap: 10, padding: 12 },
  search: { flex: 1, backgroundColor: "white", borderRadius: 10, paddingHorizontal: 14 },
  plus: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: "#6a3df0",
    alignItems: "center",
    justifyContent: "center",
  },
  plusText: { color: "white", fontSize: 28 },
  list: { padding: 12, gap: 10 },
  card: {
    backgroundColor: "white",
    borderRadius: 12,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  client: { gap: 5, flex: 1, paddingVertical: 3 },
  name: { fontSize: 16, fontWeight: "700" },
  phone: { color: "#5f5b6b", fontSize: 14 },
  delete: { color: "#c0392b", padding: 8 },
  empty: { textAlign: "center", color: "#777", padding: 24 },
  overlay: { flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 20 },
  modal: { backgroundColor: "white", borderRadius: 16, padding: 18, gap: 12 },
  title: { fontSize: 20, fontWeight: "700" },
  input: { borderColor: "#ddd", borderWidth: 1, borderRadius: 9, padding: 12 },
  hint: { color: "#777", fontSize: 13 },
  button: { backgroundColor: "#6a3df0", padding: 14, borderRadius: 10, alignItems: "center" },
  buttonText: { color: "white", fontWeight: "700" },
  cancel: { alignItems: "center", padding: 8 },
});
