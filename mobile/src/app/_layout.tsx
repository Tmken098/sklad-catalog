// КОРНЕВОЙ МАКЕТ (layout) всего приложения.
//
// Как работает Expo Router: каждый файл в папке src/app становится экраном,
// а его ПУТЬ в папках становится адресом экрана (как адреса сайта):
//
//   src/app/(tabs)/index.tsx    ->  "/"           (каталог)
//   src/app/(tabs)/cart.tsx     ->  "/cart"       (корзина)
//   src/app/product/[id].tsx    ->  "/product/5"  (товар с id = 5)
//
// Два особых вида имён:
//   (скобки)  - папка-группа: в адрес не попадает, нужна только для
//               объединения экранов (у нас: экраны с нижними вкладками);
//   [квадратные скобки] - "любое значение": один файл обслуживает все
//               товары, а число из адреса экран достаёт сам.
//
// Файл _layout.tsx - это "рамка" для всех экранов рядом и ниже.
// Этот, корневой, делает две вещи: ставит "полку" с корзиной (Context)
// и задаёт Stack ("стопку" экранов: новый экран кладётся сверху,
// кнопка "назад" снимает его).

import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { CartProvider } from "../cart/CartContext";

export default function RootLayout() {
  return (
    <CartProvider>
      <StatusBar style="auto" />
      <Stack>
        {/* Группа (tabs) со своими вкладками: у неё свой заголовок, поэтому
            у стопки его прячем. */}
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        {/* Экран товара: стопка сама рисует заголовок и кнопку "назад". */}
        <Stack.Screen name="product/[id]" options={{ title: "Товар" }} />
      </Stack>
    </CartProvider>
  );
}
