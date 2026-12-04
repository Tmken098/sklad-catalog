import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { DeviceEventEmitter, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { useSession } from "../../../auth/SessionContext";
import {
  ApiError,
  changeAdminOrderStatus,
  downloadAdminOrderPdf,
  fetchAdminOrder,
  imageUrl,
  type AdminOrderDetail,
  type OrderStatus,
} from "../../../api";
import { CURRENCY } from "../../../config";

const statusOptions: { value: OrderStatus; title: string; color: string; background: string }[] = [
  { value: "new", title: "Новая", color: "#155eef", background: "#eff6ff" },
  { value: "processing", title: "В обработке", color: "#b54708", background: "#fff7ed" },
  { value: "completed", title: "Выполнена", color: "#067647", background: "#ecfdf3" },
  { value: "cancelled", title: "Отменена", color: "#667085", background: "#f2f4f7" },
];

function amount(value: string): string {
  return `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(value))} ${CURRENCY}`;
}

function dateTime(value: string): string {
  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function downloadBlob(blob: Blob, id: number) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `order_${String(id).padStart(6, "0")}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminOrderDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const orderId = Number(rawId);
  const { token, role } = useSession();
  const [order, setOrder] = useState<AdminOrderDetail | null>(null);
  const [loadedOrderId, setLoadedOrderId] = useState<number | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [savingStatus, setSavingStatus] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<"open" | "share" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => {
        if (active) setError("");
        if (!token || role !== "admin" || !Number.isSafeInteger(orderId) || orderId <= 0) {
          throw new Error("Некорректный номер заявки.");
        }
        return fetchAdminOrder(token, orderId);
      })
      .then((result) => { if (active) setOrder(result); })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof ApiError || loadError instanceof Error
            ? loadError.message
            : "Не удалось загрузить заявку.");
        }
      })
      .finally(() => { if (active) setLoadedOrderId(orderId); });
    return () => { active = false; };
  }, [token, role, orderId, reloadVersion]);

  const loading = loadedOrderId !== orderId;

  function retryLoad() {
    setLoadedOrderId(null);
    setReloadVersion((current) => current + 1);
  }

  async function selectStatus(status: OrderStatus) {
    if (!token || role !== "admin" || !order || status === order.status || savingStatus) return;
    setSavingStatus(true);
    setError("");
    try {
      const updated = await changeAdminOrderStatus(token, order.id, status);
      setOrder(updated);
      DeviceEventEmitter.emit("adminOrdersChanged");
    } catch (updateError) {
      setError(updateError instanceof ApiError ? updateError.message : "Не удалось изменить статус.");
    } finally {
      setSavingStatus(false);
    }
  }

  async function openPdf(mode: "open" | "share") {
    if (!token || role !== "admin" || !order || pdfBusy) return;
    setPdfBusy(mode);
    setError("");
    try {
      const result = await downloadAdminOrderPdf(token, order.id);
      if (Platform.OS === "web") {
        downloadBlob(result as Blob, order.id);
      } else {
        const file = result as File;
        if (mode === "share") {
          if (!(await Sharing.isAvailableAsync())) throw new Error("Поделиться файлом на этом устройстве нельзя.");
          await Sharing.shareAsync(file.uri, {
            dialogTitle: `Заявка №${String(order.id).padStart(6, "0")}`,
            mimeType: "application/pdf",
            UTI: "com.adobe.pdf",
          });
        } else if (await File.canPreview(file)) {
          await File.preview(file, { title: `Заявка №${String(order.id).padStart(6, "0")}` });
        } else if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Открыть PDF заявки" });
        } else {
          throw new Error("На устройстве нет приложения для просмотра PDF.");
        }
      }
    } catch (pdfError) {
      setError(pdfError instanceof ApiError || pdfError instanceof Error
        ? pdfError.message
        : "Не удалось открыть PDF заявки.");
    } finally {
      setPdfBusy(null);
    }
  }

  if (loading) {
    return <View style={styles.center}><Text style={styles.muted}>Загружаем заявку…</Text></View>;
  }
  if (!order) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error || "Заявка не найдена."}</Text>
        <Pressable style={styles.retryButton} onPress={retryLoad}>
          <Text style={styles.primaryButtonText}>Повторить</Text>
        </Pressable>
      </View>
    );
  }

  const activeStatus = statusOptions.find((item) => item.value === order.status)!;
  if (role !== "admin" || !token) return null;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.numberRow}>
          <Text style={styles.orderNumber}>№{String(order.id).padStart(6, "0")}</Text>
          <View style={[styles.statusBadge, { backgroundColor: activeStatus.background }]}>
            <Text style={[styles.statusBadgeText, { color: activeStatus.color }]}>{activeStatus.title}</Text>
          </View>
        </View>
        <Text style={styles.clientName}>{order.client_name}</Text>
        <Text style={styles.infoLine}>Телефон: {order.phone}</Text>
        <Text style={styles.infoLine}>Дата: {dateTime(order.created_at)}</Text>
        {order.comment ? <Text style={styles.infoLine}>Комментарий: {order.comment}</Text> : null}
        <Text style={order.email_sent ? styles.emailSent : styles.emailPending}>
          {order.email_sent ? "PDF отправлен администратору" : "PDF пока не отправлен на почту"}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Статус заявки</Text>
        <View style={styles.statusOptions}>
          {statusOptions.map((option) => {
            const selected = option.value === order.status;
            return (
              <Pressable
                key={option.value}
                onPress={() => void selectStatus(option.value)}
                disabled={savingStatus}
                style={[
                  styles.statusOption,
                  { backgroundColor: selected ? option.background : "#f7f6fa", borderColor: selected ? option.color : "#eeeaf4" },
                  savingStatus && styles.disabled,
                ]}
              >
                <Text style={{ color: selected ? option.color : "#5b5866", fontSize: 13, fontWeight: "700" }}>
                  {option.title}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {savingStatus ? <Text style={styles.muted}>Сохраняем статус…</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Товары · {order.items.length}</Text>
        {order.items.map((item, index) => (
          <View key={`${item.product_id}-${index}`} style={styles.productRow}>
            {item.product_image_url ? (
              <Image source={{ uri: imageUrl(item.product_image_url) }} style={styles.productImage} contentFit="cover" />
            ) : <View style={[styles.productImage, styles.noImage]} />}
            <View style={styles.productInfo}>
              <Text style={styles.productName}>{item.product_name}</Text>
              <Text style={styles.productMeta}>{item.quantity} × {amount(item.price)}</Text>
              <Text style={styles.lineTotal}>{amount(item.line_total)}</Text>
            </View>
          </View>
        ))}
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Всего товаров</Text>
          <Text style={styles.totalValue}>{order.total_quantity}</Text>
        </View>
        <View style={[styles.totalRow, styles.grandTotalRow]}>
          <Text style={styles.grandTotalLabel}>Итого</Text>
          <Text style={styles.grandTotalValue}>{amount(order.total_amount)}</Text>
        </View>
      </View>

      <View style={styles.pdfButtons}>
        <Pressable
          onPress={() => void openPdf("open")}
          disabled={pdfBusy !== null}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>{pdfBusy === "open" ? "Открываем…" : "Открыть PDF заявки"}</Text>
        </Pressable>
        <Pressable
          onPress={() => void openPdf("share")}
          disabled={pdfBusy !== null}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>{pdfBusy === "share" ? "Готовим файл…" : "Поделиться / сохранить PDF"}</Text>
        </Pressable>
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f2f4" },
  content: { padding: 14, paddingBottom: 26, gap: 12 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "#f2f2f4" },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 16 },
  numberRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  orderNumber: { color: "#6a3df0", fontSize: 20, fontWeight: "800" },
  statusBadge: { borderRadius: 20, paddingHorizontal: 11, paddingVertical: 6 },
  statusBadgeText: { fontSize: 13, fontWeight: "700" },
  clientName: { color: "#292638", fontSize: 19, fontWeight: "800", marginTop: 14 },
  infoLine: { color: "#555260", fontSize: 14, marginTop: 7, lineHeight: 20 },
  emailSent: { color: "#067647", fontSize: 13, marginTop: 10, fontWeight: "600" },
  emailPending: { color: "#b54708", fontSize: 13, marginTop: 10, fontWeight: "600" },
  sectionTitle: { color: "#292638", fontSize: 17, fontWeight: "800", marginBottom: 12 },
  statusOptions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statusOption: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 8 },
  disabled: { opacity: 0.55 },
  productRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e9e7ef" },
  productImage: { width: 62, height: 62, borderRadius: 11 },
  noImage: { backgroundColor: "#e8e6ee" },
  productInfo: { flex: 1 },
  productName: { color: "#302d3c", fontSize: 15, fontWeight: "700" },
  productMeta: { color: "#73707e", fontSize: 13, marginTop: 3 },
  lineTotal: { color: "#302d3c", fontSize: 14, fontWeight: "700", marginTop: 3 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 12 },
  totalLabel: { color: "#5f5c69", fontSize: 14 },
  totalValue: { color: "#302d3c", fontSize: 15, fontWeight: "700" },
  grandTotalRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#e5e2ed", marginTop: 10 },
  grandTotalLabel: { color: "#302d3c", fontSize: 16, fontWeight: "700" },
  grandTotalValue: { color: "#302d3c", fontSize: 20, fontWeight: "800" },
  pdfButtons: { gap: 9 },
  primaryButton: { minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#6a3df0" },
  primaryButtonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  secondaryButton: { minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "#6a3df0", backgroundColor: "#fff" },
  secondaryButtonText: { color: "#6a3df0", fontSize: 14, fontWeight: "700" },
  errorText: { color: "#b42318", textAlign: "center", fontSize: 14, marginTop: 8 },
  retryButton: { backgroundColor: "#6a3df0", borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12, marginTop: 14 },
  muted: { color: "#777482", fontSize: 14 },
});
