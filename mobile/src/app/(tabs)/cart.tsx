// Вкладка "Корзина": что выбрано, сколько и на какую сумму.
// Данные берём из той же общей корзины (Context), что и каталог, поэтому
// всё, что вы добавили в каталоге, сразу видно здесь.

import { Image } from "expo-image";
import { router } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { ApiError, createOrder, imageUrl } from "../../api";
import { useCart } from "../../cart/CartContext";
import type { CartLine } from "../../cart/CartContext";
import QuantityStepper from "../../components/QuantityStepper";
import { CURRENCY } from "../../config";
import { formatCents, toCents } from "../../money";
import { useSession } from "../../auth/SessionContext";

// Одна строка корзины. Вынесена в отдельный компонент, чтобы список ниже
// читался легко.
function CartRow({ line }: { line: CartLine }) {
  const { increase, decrease } = useCart();
  const { product, quantity } = line;
  const unitCents = toCents(product.price);

  return (
    <View style={styles.row}>
      {product.image_url ? (
        <Image
          source={{ uri: imageUrl(product.image_url) }}
          style={styles.thumb}
          contentFit="cover"
        />
      ) : (
        <View style={[styles.thumb, styles.noThumb]} />
      )}
      <View style={styles.rowInfo}>
        <Text style={styles.rowName} numberOfLines={2}>
          {product.name}
        </Text>
        <Text style={styles.rowUnitPrice}>
          {formatCents(unitCents)} {CURRENCY} / {product.unit}
        </Text>
        <View style={styles.rowBottom}>
          <View style={styles.rowStepper}>
            <QuantityStepper
              quantity={quantity}
              onMinus={() => decrease(product.id)}
              onPlus={() => increase(product)}
            />
          </View>
          {/* Сумма по строке: цена за штуку * количество, в копейках. */}
          <Text style={styles.rowTotal}>
            {formatCents(unitCents * quantity)} {CURRENCY}
          </Text>
        </View>
      </View>
    </View>
  );
}

export default function CartScreen() {
  const { token, client } = useSession();
  const { lines, positionsCount, totalCents, clear } = useCart();
  const [checkoutVisible, setCheckoutVisible] = useState(false);
  const [clientName, setClientName] = useState("");
  const [phone, setPhone] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const idempotencyKey = useRef<string | null>(null);

  function openCheckout() {
    if (!idempotencyKey.current) {
      idempotencyKey.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    }
    setFormError("");
    setCheckoutVisible(true);
  }

  async function submitOrder() {
    const normalizedName = client?.name ?? clientName.trim();
    const normalizedPhone = client?.phone ?? phone.trim();
    const phoneDigits = normalizedPhone.replace(/\D/g, "");
    if (normalizedName.length < 2) {
      setFormError("Введите имя клиента (не менее 2 символов).");
      return;
    }
    if (!/^\+?[0-9()\s.-]{7,30}$/.test(normalizedPhone) || phoneDigits.length < 7) {
      setFormError("Введите корректный номер телефона.");
      return;
    }
    if (lines.length === 0) {
      setFormError("Корзина пуста. Добавьте товары перед оформлением.");
      return;
    }
    if (submittingRef.current) return;

    submittingRef.current = true;
    setSubmitting(true);
    setFormError("");
    try {
      const receipt = await createOrder(
        normalizedName,
        normalizedPhone,
        lines.map(({ product, quantity }) => ({ product_id: product.id, quantity })),
        idempotencyKey.current!,
        token ?? "",
      );
      clear();
      setCheckoutVisible(false);
      idempotencyKey.current = null;
      setClientName("");
      setPhone("");
      Alert.alert(
        "Заявка успешно оформлена!",
        `Номер заявки: ${String(receipt.id).padStart(6, "0")}\n${receipt.notification_message}`,
      );
    } catch (error) {
      const message = error instanceof ApiError
        ? error.message
        : "Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.";
      setFormError(message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  // Ранний выход: если корзина пуста, показываем подсказку и больше ничего.
  if (lines.length === 0) {
    return (
      <View style={styles.emptyScreen}>
        <Text style={styles.emptyTitle}>Корзина пуста</Text>
        <Text style={styles.emptyHint}>Добавьте товары из каталога</Text>
        <Pressable style={[styles.checkoutButton, styles.disabledButton]} disabled>
          <Text style={styles.checkoutButtonText}>Оформить заявку</Text>
        </Pressable>
        {/* router.navigate("/") = перейти на вкладку "Каталог". */}
        <Pressable style={styles.catalogButton} onPress={() => router.navigate("/")}>
          <Text style={styles.catalogButtonText}>В каталог</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={lines}
        keyExtractor={(line) => String(line.product.id)}
        renderItem={({ item }) => <CartRow line={item} />}
        contentContainerStyle={styles.list}
      />
      <View style={styles.footer}>
        <View style={styles.totalRow}>
          <Text style={styles.footerLabel}>Итого, {positionsCount} поз.</Text>
          <Text style={styles.footerTotal}>
            {formatCents(totalCents)} {CURRENCY}
          </Text>
        </View>
        <Pressable
          style={styles.checkoutButton}
          onPress={openCheckout}
          accessibilityRole="button"
          accessibilityLabel="Оформить заявку"
        >
          <Text style={styles.checkoutButtonText}>Оформить заявку</Text>
        </Pressable>
      </View>

      <Modal
        visible={checkoutVisible}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!submitting) setCheckoutVisible(false); }}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Оформление заявки</Text>
              <Pressable
                onPress={() => setCheckoutVisible(false)}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityLabel="Закрыть окно оформления"
                style={styles.closeButton}
              >
                <Text style={styles.closeButtonText}>×</Text>
              </Pressable>
            </View>
            {client ? (
              <Text style={styles.inputLabel}>Заявка будет оформлена от имени {client.name} ({client.phone}).</Text>
            ) : (
              <>
                <Text style={styles.inputLabel}>Имя клиента</Text>
                <TextInput value={clientName} onChangeText={setClientName} placeholder="Имя клиента" maxLength={200} autoCapitalize="words" returnKeyType="next" style={styles.input} editable={!submitting} accessibilityLabel="Имя клиента" />
                <Text style={styles.inputLabel}>Номер телефона</Text>
                <TextInput value={phone} onChangeText={setPhone} placeholder="+996 555 123 456" keyboardType="phone-pad" maxLength={30} returnKeyType="done" style={styles.input} editable={!submitting} accessibilityLabel="Номер телефона" />
              </>
            )}
            {formError ? <Text style={styles.formError}>{formError}</Text> : null}
            <Pressable
              style={[styles.confirmButton, submitting && styles.submittingButton]}
              onPress={() => void submitOrder()}
              disabled={submitting}
              accessibilityRole="button"
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.confirmButtonText}>Подтвердить</Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f2f4" },
  list: { padding: 12 },
  row: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 10,
    marginBottom: 10,
    gap: 12,
  },
  thumb: { width: 84, height: 84, borderRadius: 10 },
  noThumb: { backgroundColor: "#e4e4e8" },
  rowInfo: { flex: 1 },
  rowName: { fontSize: 15, fontWeight: "600" },
  rowUnitPrice: { fontSize: 13, color: "#777", marginTop: 2 },
  rowBottom: { flexDirection: "row", alignItems: "center", marginTop: 8, gap: 10 },
  rowStepper: { width: 118 },
  rowTotal: { flex: 1, textAlign: "right", fontSize: 16, fontWeight: "700" },
  footer: {
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#ccc",
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  footerLabel: { fontSize: 16, color: "#555" },
  footerTotal: { fontSize: 22, fontWeight: "700" },
  emptyScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f2f2f4",
    padding: 24,
  },
  emptyTitle: { fontSize: 20, fontWeight: "700" },
  emptyHint: { fontSize: 15, color: "#777", marginTop: 6 },
  catalogButton: {
    marginTop: 20,
    backgroundColor: "#6a3df0",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 28,
  },
  catalogButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  checkoutButton: {
    alignItems: "center",
    backgroundColor: "#6a3df0",
    borderRadius: 12,
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  disabledButton: { backgroundColor: "#b9b2cc", marginTop: 16, width: "100%" },
  checkoutButtonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "rgba(20, 17, 32, 0.48)",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 20,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  modalTitle: { color: "#242136", fontSize: 20, fontWeight: "700", flex: 1 },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f2f0f7",
  },
  closeButtonText: { color: "#514c61", fontSize: 26, lineHeight: 28 },
  inputLabel: { color: "#4c4958", fontSize: 14, fontWeight: "600", marginBottom: 6 },
  input: {
    borderColor: "#dedbe7",
    borderWidth: 1,
    borderRadius: 11,
    color: "#242136",
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 13,
    marginBottom: 14,
  },
  formError: { color: "#b42318", fontSize: 14, lineHeight: 19, marginBottom: 12 },
  confirmButton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: "#6a3df0",
    marginTop: 2,
  },
  submittingButton: { opacity: 0.75 },
  confirmButtonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
