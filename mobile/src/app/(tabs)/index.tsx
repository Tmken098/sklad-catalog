// Вкладка "Каталог": загружает товары и показывает сеткой в две колонки.
// Раньше это был файл CatalogScreen.tsx. Теперь экран живёт прямо в
// папке src/app, потому что файлы там и есть экраны.
// Заголовок "Каталог" рисует сама вкладка (см. _layout.tsx), поэтому
// своего заголовка и SafeAreaView здесь больше нет.

import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { fetchCategories, fetchProducts } from "../../api";
import type { Category, Product } from "../../api";
import ProductCard from "../../components/ProductCard";

export default function CatalogScreen() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [loadedProducts, loadedCategories] = await Promise.all([fetchProducts(), fetchCategories()]);
      setProducts(loadedProducts);
      setCategories(loadedCategories);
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
        <Pressable style={styles.retryButton} onPress={() => void load()}>
          <Text style={styles.retryText}>Повторить</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={selectedCategory === null ? products : products.filter((product) => product.category_id === selectedCategory)}
        renderItem={({ item }) => <ProductCard product={item} />}
        keyExtractor={(item) => String(item.id)}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
        ListHeaderComponent={<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          <Pressable onPress={() => setSelectedCategory(null)} style={[styles.filter, selectedCategory === null && styles.filterSelected]}><Text style={[styles.filterText, selectedCategory === null && styles.filterTextSelected]}>Все</Text></Pressable>
          {categories.map((category) => <Pressable key={category.id} onPress={() => setSelectedCategory(category.id)} style={[styles.filter, selectedCategory === category.id && styles.filterSelected]}><Text style={[styles.filterText, selectedCategory === category.id && styles.filterTextSelected]}>{category.name}</Text></Pressable>)}
        </ScrollView>}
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
  filters: { gap: 8, paddingBottom: 12 },
  filter: { backgroundColor: "#fff", borderRadius: 20, borderWidth: 1, borderColor: "#ddd", paddingHorizontal: 12, paddingVertical: 8 },
  filterSelected: { backgroundColor: "#6a3df0", borderColor: "#6a3df0" },
  filterText: { color: "#444", fontSize: 13 },
  filterTextSelected: { color: "#fff", fontWeight: "600" },
  center: { marginTop: 40 },
  error: { textAlign: "center", color: "#c0392b", padding: 16 },
  retryButton: { alignSelf: "center", backgroundColor: "#6a3df0", borderRadius: 10, paddingHorizontal: 20, paddingVertical: 11 },
  retryText: { color: "#fff", fontWeight: "700" },
  empty: { textAlign: "center", color: "#666", padding: 24 },
});
