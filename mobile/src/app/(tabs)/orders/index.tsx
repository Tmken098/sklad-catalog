import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  DeviceEventEmitter,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useSession } from "../../../auth/SessionContext";
import {
  ApiError,
  fetchAdminOrders,
  type AdminOrderPage,
  type AdminOrderSummary,
  type OrderStatus,
} from "../../../api";
import { orderStatusPresentation } from "../../../orderStatus";

const filters: { value: OrderStatus | null; title: string }[] = [
  { value: null, title: "Все" },
  { value: "new", title: "Новые" },
  { value: "processing", title: "В обработке" },
  { value: "completed", title: "Выполнены" },
  { value: "cancelled", title: "Отменены" },
];

function OrderCard({ order }: { order: AdminOrderSummary }) {
  const status = orderStatusPresentation[order.status];
  return (
    <Pressable
      style={styles.card}
      onPress={() => router.push(`/orders/${order.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`Заявка ${String(order.id).padStart(6, "0")}, ${order.client_name}`}
    >
      <View style={styles.cardTop}>
        <Text style={styles.orderNumber}>Заявка №{String(order.id).padStart(6, "0")}</Text>
        <View style={[styles.statusBadge, { backgroundColor: status.background }]}>
          <Text style={[styles.statusText, { color: status.color }]}>{status.title}</Text>
        </View>
      </View>
      <Text style={styles.customerName}>{order.client_name}</Text>
      <View style={styles.cardBottom}>
        <Text style={styles.itemCount}>Товаров: {order.item_count}</Text>
      </View>
    </Pressable>
  );
}

export default function OrdersScreen() {
  const { token, role } = useSession();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<OrderStatus | null>(null);
  const [page, setPage] = useState<AdminOrderPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);

  const reload = useCallback(async () => {
    if (!token || role !== "admin") return;
    const currentGeneration = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const result = await fetchAdminOrders(token, {
        search,
        ...(status ? { status } : {}),
        limit: 25,
        offset: 0,
      });
      if (currentGeneration === generation.current) setPage(result);
    } catch (loadError) {
      if (currentGeneration === generation.current) {
        setError(loadError instanceof ApiError ? loadError.message : "Не удалось загрузить заявки.");
      }
    } finally {
      if (currentGeneration === generation.current) setLoading(false);
    }
  }, [search, status, token, role]);

  useEffect(() => {
    const timer = setTimeout(() => { void reload(); }, 250);
    return () => clearTimeout(timer);
  }, [reload]);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener("adminOrdersChanged", () => void reload());
    const timer = setInterval(() => void reload(), 30_000);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, [reload]);

  async function loadMore() {
    if (!token || role !== "admin" || !page || loading || loadingMore || page.items.length >= page.total_count) return;
    const currentGeneration = generation.current;
    setLoadingMore(true);
    try {
      const result = await fetchAdminOrders(token, {
        search,
        ...(status ? { status } : {}),
        limit: 25,
        offset: page.items.length,
      });
      if (currentGeneration === generation.current) {
        setPage((previous) => previous ? {
          ...result,
          items: [...previous.items, ...result.items.filter(
            (candidate) => !previous.items.some((item) => item.id === candidate.id),
          )],
        } : result);
      }
    } catch (loadError) {
      if (currentGeneration === generation.current) {
        setError(loadError instanceof ApiError ? loadError.message : "Не удалось загрузить следующие заявки.");
      }
    } finally {
      if (currentGeneration === generation.current) setLoadingMore(false);
    }
  }

  const orders = page?.items ?? [];
  if (role !== "admin" || !token) return null;
  return (
    <View style={styles.screen}>
      <FlatList
        data={orders}
        keyExtractor={(order) => String(order.id)}
        renderItem={({ item }) => <OrderCard order={item} />}
        contentContainerStyle={orders.length === 0 ? styles.emptyList : styles.list}
        keyboardShouldPersistTaps="handled"
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.45}
        refreshControl={<RefreshControl refreshing={loading && orders.length > 0} onRefresh={() => void reload()} tintColor="#6a3df0" />}
        ListHeaderComponent={(
          <View>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Номер, имя или телефон"
              style={styles.searchInput}
              returnKeyType="search"
              accessibilityLabel="Поиск по номеру, имени или телефону"
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {filters.map((filter) => {
                const selected = status === filter.value;
                return (
                  <Pressable
                    key={filter.title}
                    onPress={() => setStatus(filter.value)}
                    style={[styles.filterChip, selected && styles.filterChipSelected]}
                  >
                    <Text style={[styles.filterText, selected && styles.filterTextSelected]}>{filter.title}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {page ? <Text style={styles.resultCount}>Найдено: {page.total_count}</Text> : undefined}
            {error ? <Text style={styles.errorBanner}>{error}</Text> : null}
          </View>
        )}
        ListEmptyComponent={loading ? (
          <ActivityIndicator size="large" color="#6a3df0" style={styles.spinner} />
        ) : error ? (
          <Pressable onPress={() => void reload()} style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Не удалось загрузить заявки</Text>
            <Text style={styles.retryText}>Нажмите, чтобы повторить</Text>
          </Pressable>
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>{search || status ? "Заявки не найдены" : "Заявок пока нет"}</Text>
            <Text style={styles.emptyHint}>Потяните вниз, чтобы обновить список</Text>
          </View>
        )}
        ListFooterComponent={loadingMore ? <ActivityIndicator color="#6a3df0" style={styles.footerSpinner} /> : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f2f4" },
  list: { paddingHorizontal: 14, paddingBottom: 18 },
  emptyList: { flexGrow: 1, paddingHorizontal: 14, paddingBottom: 18 },
  searchInput: {
    backgroundColor: "#fff", borderColor: "#e5e2ed", borderWidth: 1, borderRadius: 13,
    minHeight: 48, paddingHorizontal: 14, fontSize: 16, color: "#242136",
  },
  filterRow: { gap: 8, paddingVertical: 13 },
  filterChip: { borderRadius: 20, backgroundColor: "#fff", paddingVertical: 8, paddingHorizontal: 13 },
  filterChipSelected: { backgroundColor: "#6a3df0" },
  filterText: { color: "#5f5b6b", fontSize: 13, fontWeight: "600" },
  filterTextSelected: { color: "#fff" },
  resultCount: { color: "#777482", fontSize: 13, marginBottom: 8 },
  errorBanner: { color: "#b42318", backgroundColor: "#fff1f0", borderRadius: 10, padding: 10, marginBottom: 10 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 15, marginBottom: 11, elevation: 2, shadowColor: "#292638", shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  orderNumber: { color: "#6a3df0", fontSize: 15, fontWeight: "800" },
  statusBadge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  statusText: { fontSize: 12, fontWeight: "700" },
  customerName: { color: "#292638", fontSize: 17, fontWeight: "700", marginTop: 9 },
  cardBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 9 },
  itemCount: { color: "#5c5968", fontSize: 14 },
  emptyState: { alignItems: "center", justifyContent: "center", flex: 1, padding: 25, minHeight: 180 },
  emptyTitle: { color: "#343142", fontSize: 18, fontWeight: "700", textAlign: "center" },
  emptyHint: { color: "#777482", fontSize: 14, textAlign: "center", marginTop: 8 },
  retryText: { color: "#6a3df0", fontSize: 14, fontWeight: "700", marginTop: 8 },
  spinner: { marginTop: 24 },
  footerSpinner: { paddingVertical: 16 },
});
