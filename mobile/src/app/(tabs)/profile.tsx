import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useSession } from "../../auth/SessionContext";
import { fetchMyOrders, fetchMyProfile } from "../../api";
import type { AdminOrderDetail, Client } from "../../api";
import { orderStatusPresentation } from "../../orderStatus";

export default function ProfileScreen() {
  const { token } = useSession();
  const [client, setClient] = useState<Client | null>(null);
  const [orders, setOrders] = useState<AdminOrderDetail[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [profile, history] = await Promise.all([
        fetchMyProfile(token),
        fetchMyOrders(token),
      ]);
      setClient(profile);
      setOrders(history);
    } catch (error) {
      Alert.alert(
        "Ошибка",
        error instanceof Error ? error.message : "Не удалось загрузить профиль",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  if (loading && !client) {
    return <ActivityIndicator style={styles.loader} size="large" color="#6a3df0" />;
  }

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={orders}
      keyExtractor={(order) => String(order.id)}
      refreshControl={(
        <RefreshControl
          refreshing={loading}
          onRefresh={() => {
            setLoading(true);
            void load();
          }}
        />
      )}
      ListHeaderComponent={(
        <>
          <View style={styles.card}>
            <Text style={styles.name}>{client?.name}</Text>
            <Text>{client?.phone}</Text>
            <Text>{client?.address}</Text>
          </View>
          <Text style={styles.subheading}>Мои заявки</Text>
        </>
      )}
      ListEmptyComponent={<Text style={styles.empty}>Заявок пока нет</Text>}
      renderItem={({ item }) => (
        <View style={styles.order}>
          <Text style={styles.name}>Заявка №{item.id}</Text>
          <Text>Статус: {orderStatusPresentation[item.status].title}</Text>
          <Text>Сумма: {item.total_amount}</Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f2f4" },
  content: { padding: 16, gap: 10 },
  loader: { marginTop: 40 },
  subheading: { fontSize: 18, fontWeight: "700", marginTop: 14 },
  card: { backgroundColor: "white", padding: 16, borderRadius: 12, gap: 6 },
  order: { backgroundColor: "white", padding: 14, borderRadius: 12, gap: 5 },
  name: { fontWeight: "700", fontSize: 16 },
  empty: { color: "#777", padding: 10 },
});
