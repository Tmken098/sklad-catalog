// Макет с нижними вкладками: "Каталог" и "Корзина".
// Папка называется (tabs), поэтому Expo Router рисует экраны внутри неё
// с панелью вкладок снизу.

import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Tabs } from "expo-router";
import { Pressable, Text } from "react-native";

import { useSession } from "../../auth/SessionContext";
import { useCart } from "../../cart/CartContext";

export default function TabsLayout() {
  // Мы внутри CartProvider (он стоит в корневом макете), поэтому можем
  // взять корзину и показать на вкладке количество позиций.
  const { positionsCount } = useCart();
  const { role, signOut } = useSession();

  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: "#6a3df0" }}>
      <Tabs.Screen
        name="index" // файл index.tsx
        options={{
          title: "Каталог",
          headerRight: () => (
            <>
              {role === "admin" && (
                <Pressable onPress={() => router.push("/admin/product-form")} style={{ marginRight: 16 }}>
                  <Text style={{ color: "#6a3df0", fontWeight: "700" }}>Добавить</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => void signOut()}
                style={{ marginRight: 14 }}
                accessibilityRole="button"
                accessibilityLabel={role === "admin" ? "Выйти из режима администратора" : "Сменить роль"}
              >
                <Text style={{ color: "#6a3df0", fontWeight: "600" }}>
                  {role === "admin" ? "Выйти" : "Роль"}
                </Text>
              </Pressable>
            </>
          ),
          // color приходит от вкладки (активная/неактивная); "as string" говорит
          // TypeScript: "поверь, это обычная строка-цвет".
          // focused = эта вкладка сейчас открыта. Для неё рисуем
          // закрашенную иконку, для остальных контурную.
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "grid" : "grid-outline"} size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="cart" // файл cart.tsx
        options={{
          title: "Корзина",
          // Значок с числом на вкладке. undefined = значок не показывать.
          tabBarBadge: positionsCount > 0 ? positionsCount : undefined,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "cart" : "cart-outline"} size={size} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}
