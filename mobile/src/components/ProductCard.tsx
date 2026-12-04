// Карточка товара в списке: фото сверху, цена, название и кнопка "В корзину".
// Нажатие на саму карточку открывает экран товара, а нажатие на кнопку
// внизу только меняет корзину.

import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { imageUrl } from "../api";
import type { Product } from "../api";
import { useCart } from "../cart/CartContext";
import { CURRENCY } from "../config";
import { formatCents, toCents } from "../money";
import QuantityStepper from "./QuantityStepper";

type Props = {
  product: Product;
};

export default function ProductCard({ product }: Props) {
  const { quantityOf, increase, decrease } = useCart();
  const quantity = quantityOf(product.id);

  return (
    // Вся карточка теперь Pressable (нажимаемая). router.push("/product/5")
    // открывает экран товара поверх списка: кнопка "назад" вернёт обратно.
    // Кнопки внутри карточки тоже Pressable. Нажатие достаётся самой
    // внутренней из них, поэтому "В корзину" не открывает экран товара.
    <Pressable
      style={styles.card}
      onPress={() => router.push(`/product/${product.id}`)}
    >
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

      <View style={styles.info}>
        <Text style={styles.price}>
          {formatCents(toCents(product.price))} {CURRENCY}
          <Text style={styles.unit}> / {product.unit}</Text>
        </Text>
        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>
        <Text style={styles.category}>{product.category_name}</Text>

        {product.stock_quantity > 0 ? (
          <Text style={styles.unit}>{`В наличии: ${product.stock_quantity} ${product.unit}`}</Text>
        ) : null}

        {product.stock_quantity <= 0 ? (
          <View style={styles.outOfStockBadge}>
            <Text style={styles.outOfStockText}>Нет в наличии</Text>
          </View>
        ) : quantity === 0 ? (
          <Pressable
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
            onPress={() => increase(product)}
          >
            <Text style={styles.addButtonText}>В корзину</Text>
          </Pressable>
        ) : (
          <View style={styles.stepperWrap}>
            <QuantityStepper
              quantity={quantity}
              onMinus={() => decrease(product.id)}
              onPlus={() => increase(product)}
            />
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "48%",
    backgroundColor: "#fff",
    borderRadius: 14,
    marginBottom: 12,
    overflow: "hidden",
  },
  image: { width: "100%", aspectRatio: 1 },
  noImage: { backgroundColor: "#e4e4e8", alignItems: "center", justifyContent: "center" },
  noImageText: { color: "#888" },
  info: { padding: 10 },
  price: { fontSize: 17, fontWeight: "700" },
  unit: { fontSize: 13, fontWeight: "400", color: "#777" },
  name: { fontSize: 14, color: "#333", marginTop: 4, minHeight: 36 },
  category: { color: "#6a3df0", fontSize: 12, marginTop: 2 },
  outOfStockBadge: { minHeight: 38, marginTop: 10, borderRadius: 10, borderWidth: 1, borderColor: "#f1c5c1", backgroundColor: "#fff1f0", alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  outOfStockText: { color: "#b42318", fontWeight: "700", fontSize: 13 },
  addButton: {
    marginTop: 10,
    backgroundColor: "#6a3df0",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  addButtonText: { color: "#fff", fontWeight: "600", fontSize: 14 },
  stepperWrap: { marginTop: 10 },
  pressed: { opacity: 0.6 },
});
