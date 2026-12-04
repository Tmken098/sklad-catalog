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
import { ActivityIndicator, View } from "react-native";

import { SessionProvider, useSession } from "../auth/SessionContext";
import { CartProvider } from "../cart/CartContext";

function AppNavigator() {
  const { role, token, loading } = useSession();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", backgroundColor: "#f2f2f4" }}>
        <StatusBar style="auto" />
        <ActivityIndicator size="large" color="#6a3df0" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="auto" />
      <Stack>
        <Stack.Protected guard={role === null}>
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={role === "admin" && !token}>
          <Stack.Screen name="admin-login" options={{ title: "Администратор" }} />
        </Stack.Protected>
        <Stack.Protected guard={role === "client" || (role === "admin" && !!token)}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="product/[id]" options={{ title: "Товар" }} />
        </Stack.Protected>
        <Stack.Protected guard={role === "admin" && !!token}>
          <Stack.Screen name="admin/product-form" options={{ title: "Товар" }} />
          <Stack.Screen name="admin/client/[id]" options={{ title: "Информация о клиенте" }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <CartProvider>
        <AppNavigator />
      </CartProvider>
    </SessionProvider>
  );
}
