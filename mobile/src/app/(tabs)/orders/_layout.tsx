import { Redirect, Stack } from "expo-router";
import { ActivityIndicator, View } from "react-native";

import { useSession } from "../../../auth/SessionContext";

export default function OrdersLayout() {
  const { role, token, loading } = useSession();
  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color="#6a3df0" />
      </View>
    );
  }
  if (role !== "admin" || !token) return <Redirect href="/" />;
  return (
    <Stack screenOptions={{
      headerStyle: { backgroundColor: "#fff" },
      headerTintColor: "#29263a",
      headerTitleStyle: { fontWeight: "700" },
    }}>
      <Stack.Screen name="index" options={{ title: "Заявки" }} />
      <Stack.Screen name="[id]" options={{ title: "Заявка" }} />
    </Stack>
  );
}
