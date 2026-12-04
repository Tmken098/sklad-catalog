import type { OrderStatus } from "./api";

export const orderStatusPresentation: Record<OrderStatus, {
  title: string;
  color: string;
  background: string;
}> = {
  new: { title: "Новая", color: "#155eef", background: "#eff6ff" },
  processing: { title: "В обработке", color: "#b54708", background: "#fff7ed" },
  completed: { title: "Выполнена", color: "#067647", background: "#ecfdf3" },
  cancelled: { title: "Отменена", color: "#667085", background: "#f2f4f7" },
};

export const orderStatusOptions = Object.entries(orderStatusPresentation).map(([value, presentation]) => ({
  value: value as OrderStatus,
  ...presentation,
}));
