// Макет с нижними вкладками: "Каталог" и "Корзина".
// Папка называется (tabs), поэтому Expo Router рисует экраны внутри неё
// с панелью вкладок снизу.

import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";

import { useCart } from "../../cart/CartContext";

export default function TabsLayout() {
  // Мы внутри CartProvider (он стоит в корневом макете), поэтому можем
  // взять корзину и показать на вкладке количество позиций.
  const { positionsCount } = useCart();

  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: "#6a3df0" }}>
      <Tabs.Screen
        name="index" // файл index.tsx
        options={{
          title: "Каталог",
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
