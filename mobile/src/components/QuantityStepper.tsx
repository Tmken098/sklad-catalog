// Счётчик "−  3  +". Раньше этот кусок был спрятан внутри карточки, а теперь
// он нужен ещё на экране товара и в корзине. Чтобы не копировать код три
// раза, мы вынесли его в отдельный компонент и используем везде одинаково.
// (Это главная причина, зачем вообще нужны компоненты.)
//
// Компонент ничего не знает про корзину: он только рисует число и две
// кнопки, а что делать при нажатии, ему говорят снаружи через props.

import { Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
  quantity: number;
  onMinus: () => void; // тип "функция без аргументов, ничего не возвращает"
  onPlus: () => void;
  large?: boolean; // "?" = необязательный аргумент; true = крупный счётчик (для нижней панели)
};

export default function QuantityStepper({ quantity, onMinus, onPlus, large }: Props) {
  // Если large = true, добавляем к кнопке стиль с большими отступами.
  const buttonStyle = large ? [styles.button, styles.buttonLarge] : [styles.button];
  return (
    // У крупного счётчика flex: 1 = "займи всю доступную высоту": так он
    // становится вровень с соседней кнопкой. Обычному счётчику это не
    // нужно, поэтому условие "large && ..." добавляет стиль только для него.
    <View style={[styles.stepper, large && styles.stepperFill]}>
      <Pressable
        style={({ pressed }) => [...buttonStyle, pressed && styles.pressed]}
        onPress={onMinus}
        hitSlop={6} // расширяет зону нажатия на 6 единиц вокруг кнопки
      >
        <Text style={styles.buttonText}>−</Text>
      </Pressable>
      <Text style={styles.quantity}>{quantity}</Text>
      <Pressable
        style={({ pressed }) => [...buttonStyle, pressed && styles.pressed]}
        onPress={onPlus}
        hitSlop={6}
      >
        <Text style={styles.buttonText}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: {
    flexDirection: "row", // раскладывает детей в РЯД (по умолчанию - в столбик)
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f0ebff",
    borderRadius: 10,
  },
  stepperFill: { flex: 1 },
  button: { width: 44, paddingVertical: 9, alignItems: "center" },
  buttonLarge: { paddingVertical: 14 },
  buttonText: { fontSize: 20, fontWeight: "600", color: "#6a3df0" },
  quantity: { fontSize: 16, fontWeight: "700", minWidth: 28, textAlign: "center" },
  pressed: { opacity: 0.6 },
});
