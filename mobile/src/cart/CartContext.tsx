// КОРЗИНА, к которой имеют доступ все экраны.
//
// Проблема: карточка товара должна менять корзину, а панель внизу экрана
// (и позже экран корзины) должна её показывать. Это РАЗНЫЕ компоненты.
// Как им делиться одними данными?
//
// Решение: CONTEXT (контекст). Это "общая полка", которую мы ставим наверху
// приложения. Любой компонент ниже может взять с неё данные, не передавая
// их через каждый промежуточный уровень вручную:
//
//   <CartProvider>            ← ставит полку, на ней лежит корзина
//      └─ экран каталога
//           └─ карточка       ← берёт корзину через useCart()
//      └─ панель внизу        ← тоже берёт через useCart()
//
// Корзина живёт только в памяти телефона (как и планировали: серверу она
// не нужна, туда уйдёт только готовая заявка). Если закрыть приложение,
// она очистится. Сохранение на диск добавим позже.

import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

import type { Product } from "../api";
import { toCents } from "../money";

// Одна строка корзины: товар и сколько штук.
export type CartLine = { product: Product; quantity: number };

// Всё, что корзина умеет и показывает.
type CartValue = {
  lines: CartLine[];
  quantityOf: (productId: number) => number;
  increase: (product: Product) => void; // +1 (если товара нет, добавит)
  decrease: (productId: number) => void; // -1 (на нуле уберёт из корзины)
  clear: () => void;
  positionsCount: number; // сколько РАЗНЫХ товаров в корзине
  totalCents: number; // общая сумма в копейках
};

// null = "полку ещё не поставили". Проверим это в useCart ниже.
const CartContext = createContext<CartValue | null>(null);

// Компонент-"полка". children = всё, что внутри него (всё приложение).
export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);

  // ВАЖНО: в React списки и объекты в состоянии нельзя менять "на месте"
  // (lines.push(...)). React сравнивает старое и новое значение, и если
  // это тот же самый список, он решит "ничего не изменилось" и не
  // перерисует экран. Поэтому мы каждый раз создаём НОВЫЙ список.
  //
  // setLines(prev => ...) = "возьми текущий список (prev) и верни новый".
  // Так безопаснее, чем читать lines напрямую: если нажать "+" быстро
  // несколько раз, каждое нажатие увидит результат предыдущего.
  function increase(product: Product) {
    setLines((prev) => {
      const current = prev.find((line) => line.product.id === product.id)?.quantity ?? 0;
      if (current >= product.stock_quantity) return prev;
      const exists = prev.some((l) => l.product.id === product.id);
      if (!exists) return [...prev, { product, quantity: 1 }]; // [...prev, x] = копия + x
      return prev.map((l) =>
        l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l,
      );
    });
  }

  function decrease(productId: number) {
    setLines((prev) =>
      prev
        .map((l) => (l.product.id === productId ? { ...l, quantity: l.quantity - 1 } : l))
        .filter((l) => l.quantity > 0), // filter = оставить только строки, где количество > 0
    );
  }

  function clear() {
    setLines([]);
  }

  function quantityOf(productId: number): number {
    return lines.find((l) => l.product.id === productId)?.quantity ?? 0;
  }

  // Итоги считаем из списка каждый раз, а не храним отдельно: так они
  // никогда не разойдутся с содержимым корзины.
  // reduce = "свернуть список в одно значение" (как sum(...) в Python).
  const totalCents = lines.reduce((sum, l) => sum + toCents(l.product.price) * l.quantity, 0);

  const value: CartValue = {
    lines,
    quantityOf,
    increase,
    decrease,
    clear,
    positionsCount: lines.length,
    totalCents,
  };

  // Всё, что лежит в value, становится доступно компонентам внутри.
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

// Хук (hook) = функция для компонентов, имя начинается с "use".
// Компонент вызывает useCart() и получает корзину.
export function useCart(): CartValue {
  const value = useContext(CartContext);
  if (value === null) {
    throw new Error("useCart() нужно вызывать внутри <CartProvider>");
  }
  return value;
}
