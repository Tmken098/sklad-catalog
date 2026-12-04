import { useCallback, useState } from "react";
import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { ApiError, fetchAdminClient, fetchAdminClientOrders } from "../../../api";
import type { AdminOrderSummary, Client } from "../../../api";
import { useSession } from "../../../auth/SessionContext";
import { orderStatusPresentation } from "../../../orderStatus";

function formatDate(value: string): string {
  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AdminClientDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const clientId = Number(rawId);
  const { role, token, signOut } = useSession();
  const [client, setClient] = useState<Client | null>(null);
  const [orders, setOrders] = useState<AdminOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!token || role !== "admin" || !Number.isSafeInteger(clientId) || clientId <= 0) return;
    setLoading(true);
    setError("");
    try {
      const [clientData, clientOrders] = await Promise.all([
        fetchAdminClient(token, clientId),
        fetchAdminClientOrders(token, clientId),
      ]);
      setClient(clientData);
      setOrders(clientOrders);
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 401) {
        void signOut();
      } else {
        setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить клиентов");
      }
    } finally {
      setLoading(false);
    }
  }, [token, role, clientId, signOut]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  if (role !== "admin" || !token) return null;

  return (
    <>
      <Stack.Screen options={{ title: client?.name ?? "Информация о клиенте" }} />
      {loading && !client ? (
        <ActivityIndicator size="large" color="#6a3df0" style={styles.loader} />
      ) : error && !client ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
          <Pressable style={styles.retryButton} onPress={() => void load()}>
            <Text style={styles.retryText}>Повторить</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          style={styles.screen}
          contentContainerStyle={styles.content}
          data={orders}
          keyExtractor={(order) => String(order.id)}
          refreshControl={(
            <RefreshControl refreshing={loading} onRefresh={() => void load()} />
          )}
          ListHeaderComponent={(
            <>
              {error ? <Text style={styles.errorBanner}>{error}</Text> : null}
              <View style={styles.infoCard}>
                <Text style={styles.sectionTitle}>Информация о клиенте</Text>
                <View style={styles.infoRow}>
                  <Text style={styles.label}>Имя</Text>
                  <Text style={styles.value}>{client?.name}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.label}>Телефон</Text>
                  <Text style={styles.value}>{client?.phone}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.label}>Адрес</Text>
                  <Text style={styles.value}>{client?.address}</Text>
                </View>
              </View>
              <Text style={styles.historyTitle}>Заявки клиента</Text>
            </>
          )}
          ListEmptyComponent={(
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>У этого клиента пока нет заявок</Text>
            </View>
          )}
          renderItem={({ item }) => {
            const status = orderStatusPresentation[item.status];
            return (
              <Pressable
                style={styles.orderCard}
                onPress={() => router.push(`/orders/${item.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`Заявка ${String(item.id).padStart(6, "0")}, ${status.title}`}
              >
                <View style={styles.orderTop}>
                  <Text style={styles.orderNumber}>
                    Заявка №{String(item.id).padStart(6, "0")}
                  </Text>
                  <View style={[styles.statusBadge, { backgroundColor: status.background }]}>
                    <Text style={[styles.statusText, { color: status.color }]}>
                      {status.title}
                    </Text>
                  </View>
                </View>
                <Text style={styles.orderMeta}>Товаров: {item.item_count}</Text>
                <Text style={styles.orderDate}>{formatDate(item.created_at)}</Text>
              </Pressable>
            );
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f2f4" },
  content: { padding: 14, paddingBottom: 24 },
  loader: { marginTop: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  error: { color: "#b42318", textAlign: "center", marginBottom: 14 },
  errorBanner: { color: "#b42318", backgroundColor: "#fff1f0", borderRadius: 10, padding: 11, marginBottom: 10 },
  retryButton: { backgroundColor: "#6a3df0", borderRadius: 10, paddingHorizontal: 18, paddingVertical: 11 },
  retryText: { color: "#fff", fontWeight: "700" },
  infoCard: { backgroundColor: "#fff", borderRadius: 16, padding: 16, elevation: 2, shadowColor: "#292638", shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  sectionTitle: { color: "#292638", fontSize: 18, fontWeight: "700", marginBottom: 6 },
  infoRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#e8e6ee", paddingVertical: 11, gap: 4 },
  label: { color: "#777482", fontSize: 13 },
  value: { color: "#292638", fontSize: 16, fontWeight: "600" },
  historyTitle: { color: "#292638", fontSize: 19, fontWeight: "700", marginTop: 22, marginBottom: 11 },
  emptyState: { backgroundColor: "#fff", borderRadius: 14, padding: 20, alignItems: "center" },
  emptyText: { color: "#5f5b6b", fontSize: 15, textAlign: "center" },
  orderCard: { backgroundColor: "#fff", borderRadius: 15, padding: 15, marginBottom: 10, elevation: 2, shadowColor: "#292638", shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  orderTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  orderNumber: { color: "#6a3df0", fontSize: 15, fontWeight: "800" },
  statusBadge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  statusText: { fontSize: 12, fontWeight: "700" },
  orderMeta: { color: "#5c5968", fontSize: 14, marginTop: 10 },
  orderDate: { color: "#777482", fontSize: 13, marginTop: 6 },
});
