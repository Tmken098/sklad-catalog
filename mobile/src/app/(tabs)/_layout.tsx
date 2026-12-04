// Макет с нижними вкладками: "Каталог" и "Корзина".
// Папка называется (tabs), поэтому Expo Router рисует экраны внутри неё
// с панелью вкладок снизу.

import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Tabs } from "expo-router";
import { DeviceEventEmitter, Pressable, Text } from "react-native";
import { useEffect, useState } from "react";

import { useSession } from "../../auth/SessionContext";
import { useCart } from "../../cart/CartContext";
import { fetchAdminOrderCounts } from "../../api";

export default function TabsLayout() {
  // Мы внутри CartProvider (он стоит в корневом макете), поэтому можем
  // взять корзину и показать на вкладке количество позиций.
  const { positionsCount } = useCart();
  const { role, token, signOut } = useSession();
  const [newOrderCount, setNewOrderCount] = useState(0);

  useEffect(() => {
    if (role !== "admin" || !token) {
      return;
    }
    let active = true;
    const refreshCount = () => {
      void fetchAdminOrderCounts(token)
        .then((counts) => { if (active) setNewOrderCount(counts.new_count); })
        .catch(() => undefined);
    };
    refreshCount();
    const subscription = DeviceEventEmitter.addListener("adminOrdersChanged", refreshCount);
    const timer = setInterval(refreshCount, 30_000);
    return () => {
      active = false;
      subscription.remove();
      clearInterval(timer);
    };
  }, [role, token]);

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
      <Tabs.Screen
        name="orders"
        options={{
          title: "Заявки",
          tabBarShowLabel: false,
          href: role === "admin" && token ? "/orders" : null,
          tabBarBadge: newOrderCount > 0 ? newOrderCount : undefined,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "receipt" : "receipt-outline"}
              size={size}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen name="clients" options={{ title: "Клиенты", href: role === "admin" && token ? "/clients" : null, tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "people" : "people-outline"} size={size} color={color as string} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Личный кабинет", tabBarShowLabel: false, href: role === "client" ? "/profile" : null, tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "person" : "person-outline"} size={size} color={color as string} /> }} />
    </Tabs>
  );
}
