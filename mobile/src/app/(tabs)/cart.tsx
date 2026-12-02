// Вкладка "Корзина": что выбрано, сколько и на какую сумму.
// Данные берём из той же общей корзины (Context), что и каталог, поэтому
// всё, что вы добавили в каталоге, сразу видно здесь.

import { Image } from "expo-image";
import { router } from "expo-router";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { imageUrl } from "../../api";
import { useCart } from "../../cart/CartContext";
import type { CartLine } from "../../cart/CartContext";
import QuantityStepper from "../../components/QuantityStepper";
import { CURRENCY } from "../../config";
import { formatCents, toCents } from "../../money";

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
  const { lines, positionsCount, totalCents } = useCart();

  // Ранний выход: если корзина пуста, показываем подсказку и больше ничего.
  if (lines.length === 0) {
    return (
      <View style={styles.emptyScreen}>
        <Text style={styles.emptyTitle}>Корзина пуста</Text>
        <Text style={styles.emptyHint}>Добавьте товары из каталога</Text>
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
        <Text style={styles.footerLabel}>Итого, {positionsCount} поз.</Text>
        <Text style={styles.footerTotal}>
          {formatCents(totalCents)} {CURRENCY}
        </Text>
      </View>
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
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#ccc",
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
});
