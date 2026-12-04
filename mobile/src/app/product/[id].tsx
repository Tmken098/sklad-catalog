// Экран товара. Файл называется [id].tsx: квадратные скобки значат, что
// "id" - переменная часть адреса. Для адреса /product/5 Expo Router откроет
// ЭТОТ файл и скажет ему, что id = "5". Так один файл обслуживает все товары.

import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError, deleteProduct, fetchProduct, imageUrl } from "../../api";
import type { Product } from "../../api";
import { useSession } from "../../auth/SessionContext";
import { useCart } from "../../cart/CartContext";
import QuantityStepper from "../../components/QuantityStepper";
import { CURRENCY } from "../../config";
import { formatCents, toCents } from "../../money";

export default function ProductScreen() {
  // useLocalSearchParams = "достань переменные из адреса этого экрана".
  // Число из адреса приходит строкой: "5", а не 5.
  const { id } = useLocalSearchParams<{ id: string }>();

  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { quantityOf, increase, decrease } = useCart();
  const { role, token, signOut } = useSession();

  // Отступ снизу под системную полосу жестов, чтобы панель не пряталась за ней.
  const insets = useSafeAreaInsets();

  function confirmDelete() {
    if (!product || !token) return;
    Alert.alert(
      "Удалить товар?",
      `«${product.name}» будет удалён из каталога.`,
      [
        { text: "Отмена", style: "cancel" },
        {
          text: "Удалить",
          style: "destructive",
          onPress: () => {
            void deleteProduct(token, product.id)
              .then(() => router.back())
              .catch(async (error: unknown) => {
                if (error instanceof ApiError && error.status === 401) await signOut();
                Alert.alert("Не удалось удалить товар", error instanceof Error ? error.message : "Проверьте соединение с сервером.");
              });
          },
        },
      ],
    );
  }

  // Загружаем товар при открытии экрана. В списке зависимостей стоит [id]:
  // эффект перезапустится, если id поменяется.
  // .then(...) / .catch(...) делают то же, что await и try/except, только
  // в виде цепочки: "когда получишь ответ, сделай это; если ошибка, вот это".
  useEffect(() => {
    fetchProduct(id)
      .then(setProduct)
      .catch((e: unknown) =>
        setError(e instanceof Error && e.message === "Товар не найден"
          ? "Товар не найден"
          : "Не удалось загрузить товар. Проверьте интернет и адрес сервера."),
      );
  }, [id]);

  if (error) {
    return <Text style={styles.error}>{error}</Text>;
  }
  if (product === null) {
    return <ActivityIndicator size="large" style={styles.center} />;
  }

  const quantity = quantityOf(product.id);

  return (
    <View style={styles.screen}>
      {/* ScrollView = содержимое, которое можно прокручивать (описание
          может быть длинным и не поместиться на экран). */}
      <ScrollView>
        <View style={styles.imageFrame}>
          {product.image_url ? (
            <Image
              source={{ uri: imageUrl(product.image_url) }}
              style={styles.image}
              contentFit="cover"
              transition={150}
            />
          ) : (
            <View style={[styles.image, styles.noImage]}>
              <Text style={styles.noImageText}>Нет фото</Text>
            </View>
          )}
        </View>

        <View style={styles.body}>
          <View style={styles.productCard}>
            <Text style={styles.name}>{product.name}</Text>
            <Text style={styles.category}>{product.category_name}</Text>
            <Text style={styles.price}>
              {formatCents(toCents(product.price))} {CURRENCY}
              <Text style={styles.unit}> / {product.unit}</Text>
            </Text>
            {product.stock_quantity > 0 ? (
              <Text style={styles.availability}>{`В наличии: ${product.stock_quantity} ${product.unit}`}</Text>
            ) : null}
            <View style={styles.descriptionBlock}>
              <Text style={styles.sectionTitle}>Описание</Text>
              <Text style={styles.description}>
                {product.description || "Описание пока не добавлено."}
              </Text>
            </View>
            {role === "admin" && (
              <View style={styles.adminActions}>
                <Pressable
                  style={styles.editButton}
                  onPress={() => router.push(`/admin/product-form?id=${product.id}`)}
                >
                  <Text style={styles.editButtonText}>Редактировать товар</Text>
                </Pressable>
                <Pressable style={styles.deleteButton} onPress={confirmDelete}>
                  <Text style={styles.deleteButtonText}>Удалить товар</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: 12 + insets.bottom }]}>
        {product.stock_quantity <= 0 ? (
          <View style={styles.outOfStockBadge}>
            <Text style={styles.outOfStockText}>Нет в наличии</Text>
          </View>
        ) : quantity === 0 ? (
          <Pressable
            style={({ pressed }) => [styles.mainButton, pressed && styles.pressed]}
            onPress={() => increase(product)}
          >
            <Text style={styles.mainButtonText}>Добавить в корзину</Text>
          </Pressable>
        ) : (
          <>
            {/* Слева кнопка перехода в корзину, справа счётчик. Как на
                маркетплейсах: товар уже в корзине, можно докрутить количество. */}
            <Pressable
              style={({ pressed }) => [styles.mainButton, styles.goToCart, pressed && styles.pressed]}
              // dismissTo = "закрой этот экран и вернись к вкладкам, открыв
              // вкладку Корзина". Так мы не плодим вторую копию вкладок
              // поверх первой, а каталог остаётся как был (с прокруткой).
              onPress={() => router.dismissTo("/cart")}
            >
              <Text style={styles.mainButtonText}>В корзине</Text>
              <Text style={styles.mainButtonHint}>Перейти в корзину</Text>
            </Pressable>
            <View style={styles.stepperWrap}>
              <QuantityStepper
                large
                quantity={quantity}
                onMinus={() => decrease(product.id)}
                onPlus={() => increase(product)}
              />
            </View>
          </>
          )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff" },
  center: { marginTop: 40 },
  error: { textAlign: "center", color: "#c0392b", padding: 24 },
  imageFrame: { marginHorizontal: 16, marginTop: 14, borderRadius: 18, overflow: "hidden", backgroundColor: "#e4e4e8" },
  image: { width: "100%", aspectRatio: 1.15, maxHeight: 340 },
  noImage: { backgroundColor: "#e4e4e8", alignItems: "center", justifyContent: "center" },
  noImageText: { color: "#888" },
  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 20 },
  productCard: { backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: "#eeedf2", padding: 18, elevation: 2, shadowColor: "#292638", shadowOpacity: 0.05, shadowRadius: 7, shadowOffset: { width: 0, height: 2 } },
  price: { fontSize: 27, fontWeight: "800", color: "#292638", marginTop: 13 },
  unit: { fontSize: 15, fontWeight: "400", color: "#777" },
  name: { fontSize: 23, lineHeight: 29, fontWeight: "800", color: "#292638" },
  availability: { fontSize: 15, color: "#4d4a58", marginTop: 10 },
  category: { alignSelf: "flex-start", overflow: "hidden", borderRadius: 14, backgroundColor: "#f0ebff", color: "#6a3df0", fontSize: 13, fontWeight: "600", paddingHorizontal: 11, paddingVertical: 6, marginTop: 9 },
  descriptionBlock: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#e5e2ed", marginTop: 18, paddingTop: 15 },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: "#292638" },
  description: { fontSize: 16, color: "#4d4a58", marginTop: 8, lineHeight: 23 },
  adminActions: { gap: 10, marginTop: 22 },
  editButton: { backgroundColor: "#f0ebff", borderRadius: 10, padding: 13, alignItems: "center" },
  editButtonText: { color: "#6a3df0", fontSize: 15, fontWeight: "700" },
  deleteButton: { borderColor: "#c0392b", borderWidth: 1, borderRadius: 10, padding: 12, alignItems: "center" },
  deleteButtonText: { color: "#c0392b", fontWeight: "600" },
  bottomBar: {
    flexDirection: "row",
    gap: 12, // расстояние между элементами ряда
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, // тончайшая линия, какую позволяет экран
    borderTopColor: "#ccc",
    backgroundColor: "#fff",
  },
  outOfStockBadge: { flex: 1, minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: "#f1c5c1", backgroundColor: "#fff1f0", alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  outOfStockText: { color: "#b42318", fontSize: 16, fontWeight: "700" },
  mainButton: {
    flex: 1,
    backgroundColor: "#6a3df0",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  goToCart: { flex: 1.3 }, // чуть шире счётчика
  mainButtonText: { color: "#fff", fontSize: 17, fontWeight: "700" },
  mainButtonHint: { color: "#e6dcff", fontSize: 12, marginTop: 2 },
  stepperWrap: { flex: 1, justifyContent: "center" },
  pressed: { opacity: 0.6 },
});
