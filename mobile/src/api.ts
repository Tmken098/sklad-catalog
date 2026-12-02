// Всё общение с сервером собрано в одном файле.
// Экраны не знают про адреса и fetch: они просто вызывают fetchProducts().
//
// Это обычный TypeScript (не React), он очень похож на Python с type hints.

import { API_URL } from "./config";

// type = описание "формы" данных, как схемы Pydantic на сервере.
// Поля совпадают с ProductOut из backend/app/schemas.py.
// "string | null" значит "строка или null" (как str | None в Python).
export type Product = {
  id: number;
  name: string;
  description: string;
  price: string; // сервер присылает деньги строкой, например "180.00"
  unit: string;
  image_url: string | null;
  in_stock: boolean;
  category_id: number;
};

// Сервер хранит у товара только путь к фото ("/static/images/bucket.jpg").
// Чтобы приложение могло его загрузить, дописываем адрес сервера спереди.
export function imageUrl(path: string): string {
  return `${API_URL}${path}`;
}

// async/await работает так же, как в Python: функция "ждёт" ответа сети,
// не замораживая приложение. Promise<Product[]> = "в будущем вернёт
// список товаров" (аналог корутины, которая вернёт list[Product]).
export async function fetchProducts(): Promise<Product[]> {
  // fetch = "сделай HTTP-запрос" (в Python это requests.get / httpx.get).
  const response = await fetch(`${API_URL}/products`);

  // fetch не бросает ошибку на 404 или 500, поэтому проверяем сами.
  if (!response.ok) {
    throw new Error(`Сервер ответил ошибкой ${response.status}`);
  }

  // .json() превращает текст ответа в объекты (как response.json() в Python).
  return response.json();
}

// Один товар по id: нужен экрану товара. Сервер отвечает 404, если такого нет.
export async function fetchProduct(id: string): Promise<Product> {
  const response = await fetch(`${API_URL}/products/${id}`);
  if (response.status === 404) {
    throw new Error("Товар не найден");
  }
  if (!response.ok) {
    throw new Error(`Сервер ответил ошибкой ${response.status}`);
  }
  return response.json();
}
