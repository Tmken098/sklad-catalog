// Вкладка "Каталог": загружает товары и показывает сеткой в две колонки.
// Раньше это был файл CatalogScreen.tsx. Теперь экран живёт прямо в
// папке src/app, потому что файлы там и есть экраны.
// Заголовок "Каталог" рисует сама вкладка (см. _layout.tsx), поэтому
// своего заголовка и SafeAreaView здесь больше нет.

import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ActivityIndicator, Button, FlatList, StyleSheet, Text, View } from "react-native";

import { fetchProducts } from "../../api";
import type { Product } from "../../api";
import ProductCard from "../../components/ProductCard";

export default function CatalogScreen() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProducts(await fetchProducts());
    } catch {
      setError("Не удалось загрузить товары. Проверьте адрес сервера в файле .env");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (loading) {
    return <ActivityIndicator size="large" style={styles.center} />;
  }

  if (error) {
    return (
      <View style={styles.screen}>
        <Text style={styles.error}>{error}</Text>
        <Button title="Повторить" onPress={load} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={products}
        renderItem={({ item }) => <ProductCard product={item} />}
        keyExtractor={(item) => String(item.id)}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>Товаров пока нет. Сервер ответил, но в базе пусто.</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f2f4" },
  list: { paddingHorizontal: 12, paddingTop: 12 },
  row: { justifyContent: "space-between" },
  center: { marginTop: 40 },
  error: { textAlign: "center", color: "#c0392b", padding: 16 },
  empty: { textAlign: "center", color: "#666", padding: 24 },
});
