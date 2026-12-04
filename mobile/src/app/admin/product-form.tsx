import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  ApiError,
  createProduct,
  fetchCategories,
  fetchProduct,
  imageUrl as resolveImageUrl,
  uploadProductImage,
  updateProduct,
} from "../../api";
import type { Category, ProductInput } from "../../api";
import { useSession } from "../../auth/SessionContext";

export default function ProductFormScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const productId = params.id ? Number(params.id) : null;
  const { token, signOut } = useSession();
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState("шт");
  const [imageUrl, setImageUrl] = useState("");
  const [selectedImage, setSelectedImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [uploadedImagePath, setUploadedImagePath] = useState<string | null>(null);
  const [stockQuantity, setStockQuantity] = useState("0");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const loadedCategories = await fetchCategories();
        if (!active) return;
        setCategories(loadedCategories);
        setCategoryId(loadedCategories[0]?.id ?? null);
        if (productId !== null && Number.isInteger(productId)) {
          const product = await fetchProduct(String(productId));
          if (!active) return;
          setName(product.name);
          setDescription(product.description);
          setPrice(product.price);
          setUnit(product.unit);
          setImageUrl(product.image_url ?? "");
          setStockQuantity(String(product.stock_quantity));
          setCategoryId(product.category_id);
        }
      } catch (error) {
        if (active) {
          setLoadError(error instanceof Error ? error.message : "Проверьте соединение с сервером.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [productId]);

  async function chooseImage() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.9,
        exif: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset || asset.type === "video") {
        Alert.alert("Не удалось выбрать фотографию", "Выберите файл изображения.");
        return;
      }
      if (asset.fileSize && asset.fileSize > 8 * 1024 * 1024) {
        Alert.alert("Файл слишком большой", "Максимальный размер фотографии — 8 МБ.");
        return;
      }
      setUploadedImagePath(null);
      setSelectedImage(asset);
    } catch (error) {
      Alert.alert("Не удалось открыть галерею", error instanceof Error ? error.message : "Попробуйте выбрать фотографию ещё раз.");
    }
  }

  function cancelImageChange() {
    setSelectedImage(null);
    setUploadedImagePath(null);
  }

  async function save() {
    const normalizedPrice = price.trim().replace(",", ".");
    const validPrice = /^\d+(\.\d{1,2})?$/.test(normalizedPrice)
      && Number.isFinite(Number(normalizedPrice))
      && Number(normalizedPrice) > 0;
    if (!name.trim() || !unit.trim() || !categoryId || !validPrice) {
      Alert.alert("Проверьте поля", "Укажите название, положительную цену, единицу измерения и категорию.");
      return;
    }
    if (!/^\d+$/.test(stockQuantity) || !Number.isSafeInteger(Number(stockQuantity))) { Alert.alert("Проверьте количество", "Укажите целое неотрицательное число."); return; }
    if (!token) {
      await signOut();
      return;
    }
    let savedImagePath = uploadedImagePath ?? (imageUrl.trim() || null);
    setBusy(true);
    try {
      if (selectedImage) {
        savedImagePath = await uploadProductImage(token, selectedImage);
        setUploadedImagePath(savedImagePath);
        setSelectedImage(null);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await signOut();
      Alert.alert("Не удалось загрузить фотографию", error instanceof Error ? error.message : "Проверьте соединение с сервером.");
      setBusy(false);
      return;
    }

    const payload: ProductInput = {
      name: name.trim(),
      description: description.trim(),
      price: normalizedPrice,
      unit: unit.trim(),
      image_url: savedImagePath,
      in_stock: Number(stockQuantity) > 0,
      stock_quantity: Number(stockQuantity),
      category_id: categoryId,
    };
    try {
      if (productId === null) await createProduct(token, payload);
      else await updateProduct(token, productId, payload);
      router.back();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await signOut();
      Alert.alert("Не удалось сохранить товар", error instanceof Error ? error.message : "Проверьте соединение с сервером.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <ActivityIndicator size="large" style={styles.loader} />;
  if (loadError) {
    return (
      <View style={[styles.screen, styles.loadErrorScreen]}>
        <Text style={styles.loadErrorText}>Не удалось загрузить данные товара: {loadError}</Text>
        <Pressable style={styles.cancelButton} onPress={() => router.back()}>
          <Text style={styles.cancelText}>Вернуться</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>{productId === null ? "Новый товар" : "Редактирование товара"}</Text>

      <Text style={styles.label}>Название</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={200} placeholder="Например, ведро 10 л" />

      <Text style={styles.label}>Описание</Text>
      <TextInput
        style={[styles.input, styles.multiline]}
        value={description}
        onChangeText={setDescription}
        maxLength={10000}
        placeholder="Краткое описание товара"
        multiline
        textAlignVertical="top"
      />

      <View style={styles.row}>
        <View style={styles.half}>
          <Text style={styles.label}>Цена</Text>
          <TextInput style={styles.input} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0.00" />
        </View>
        <View style={styles.half}>
          <Text style={styles.label}>Единица</Text>
          <TextInput style={styles.input} value={unit} onChangeText={setUnit} maxLength={20} placeholder="шт" />
        </View>
      </View>

      <Text style={styles.label}>Фотография товара</Text>
      {(selectedImage || uploadedImagePath || imageUrl) ? (
        <Image
          source={{
            uri: selectedImage?.uri
              ?? (uploadedImagePath ? resolveImageUrl(uploadedImagePath) : resolveImageUrl(imageUrl)),
          }}
          style={styles.imagePreview}
          contentFit="contain"
        />
      ) : (
        <View style={[styles.imagePreview, styles.emptyPreview]}>
          <Text style={styles.hint}>Фотография не выбрана</Text>
        </View>
      )}
      <Pressable style={styles.chooseImageButton} onPress={() => void chooseImage()} disabled={busy}>
        <Text style={styles.chooseImageText}>
          {selectedImage || uploadedImagePath ? "Выбрать другую фотографию" : "Выбрать фотографию"}
        </Text>
      </Pressable>
      {(selectedImage || uploadedImagePath) && (
        <Pressable style={styles.cancelImageButton} onPress={cancelImageChange} disabled={busy}>
          <Text style={styles.cancelImageText}>Отменить замену</Text>
        </Pressable>
      )}

      <Text style={styles.label}>Категория</Text>
      {categories.length === 0 ? (
        <Text style={styles.hint}>На сервере пока нет категорий. Добавьте категорию в базу данных, затем повторите.</Text>
      ) : (
        <View style={styles.categories}>
          {categories.filter((category) => ["Инструмент", "Хоз. вещи", "Перчатки"].includes(category.name)).map((category) => (
            <Pressable
              key={category.id}
              style={[styles.category, category.id === categoryId && styles.categorySelected]}
              onPress={() => setCategoryId(category.id)}
            >
              <Text style={[styles.categoryText, category.id === categoryId && styles.categoryTextSelected]}>{category.name}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <View style={styles.stockRow}>
        <Text style={styles.stockLabel}>Количество на складе</Text>
        <TextInput style={[styles.input, { width: 100 }]} value={stockQuantity} onChangeText={setStockQuantity} keyboardType="number-pad" />
      </View>

      <Pressable style={[styles.saveButton, busy && styles.disabled]} onPress={() => void save()} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Сохранить</Text>}
      </Pressable>
      <Pressable style={styles.cancelButton} onPress={() => router.back()} disabled={busy}>
        <Text style={styles.cancelText}>Отмена</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f2f4" },
  content: { padding: 16, paddingBottom: 32 },
  loader: { marginTop: 40 },
  loadErrorScreen: { justifyContent: "center", padding: 20 },
  loadErrorText: { color: "#c0392b", textAlign: "center", lineHeight: 21 },
  heading: { fontSize: 22, fontWeight: "700", marginBottom: 12 },
  label: { color: "#444", fontSize: 14, fontWeight: "600", marginTop: 12, marginBottom: 6 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#ddd", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16 },
  multiline: { minHeight: 92 },
  row: { flexDirection: "row", gap: 12 },
  half: { flex: 1 },
  categories: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  category: { borderRadius: 18, backgroundColor: "#fff", borderWidth: 1, borderColor: "#ddd", paddingHorizontal: 12, paddingVertical: 9 },
  categorySelected: { backgroundColor: "#6a3df0", borderColor: "#6a3df0" },
  categoryText: { color: "#444" },
  categoryTextSelected: { color: "#fff", fontWeight: "600" },
  hint: { color: "#777", lineHeight: 20 },
  imagePreview: { width: "100%", height: 210, backgroundColor: "#fff", borderRadius: 12, marginTop: 4 },
  emptyPreview: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#ddd", borderStyle: "dashed" },
  chooseImageButton: { alignItems: "center", padding: 13, backgroundColor: "#f0ebff", borderRadius: 10, marginTop: 10 },
  chooseImageText: { color: "#6a3df0", fontWeight: "700" },
  cancelImageButton: { alignItems: "center", padding: 10 },
  cancelImageText: { color: "#777", fontWeight: "600" },
  stockRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#fff", borderRadius: 10, paddingHorizontal: 12, marginTop: 18 },
  stockLabel: { fontSize: 15, fontWeight: "600" },
  saveButton: { minHeight: 48, backgroundColor: "#6a3df0", borderRadius: 10, alignItems: "center", justifyContent: "center", marginTop: 20 },
  saveText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  disabled: { opacity: 0.65 },
  cancelButton: { alignItems: "center", padding: 14 },
  cancelText: { color: "#6a3df0", fontWeight: "600" },
});
