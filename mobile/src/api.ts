// Всё общение с сервером собрано в одном файле.
// Экраны не знают про адреса и fetch: они просто вызывают fetchProducts().
//
// Это обычный TypeScript (не React), он очень похож на Python с type hints.

import { API_URL } from "./config";
import { Platform } from "react-native";
import type { ImagePickerAsset } from "expo-image-picker";
import { File, Paths } from "expo-file-system";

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
  stock_quantity: number;
  category_id: number;
  category_name: string;
};

export type Category = { id: number; name: string };

export type ProductInput = Omit<Product, "id" | "price" | "category_name"> & { price: string };
export type Client = { id: number; name: string; phone: string; address: string; created_at: string };

export type OrderReceipt = {
  id: number;
  shop_name: string;
  phone: string;
  comment: string;
  status: string;
  total_amount: string;
  email_sent: boolean;
  pdf_generated: boolean;
  notification_message: string;
};

export type OrderStatus = "new" | "processing" | "completed" | "cancelled";

export type AdminOrderSummary = {
  id: number;
  client_name: string;
  phone: string;
  created_at: string;
  total_amount: string;
  email_sent: boolean;
  item_count: number;
  status: OrderStatus;
};

export type AdminOrderPage = {
  items: AdminOrderSummary[];
  total_count: number;
  new_count: number;
};

export type AdminOrderDetail = {
  id: number;
  client_name: string;
  phone: string;
  comment: string;
  created_at: string;
  status: OrderStatus;
  email_sent: boolean;
  total_quantity: number;
  total_amount: string;
  items: {
    product_id: number;
    product_name: string;
    product_image_url: string | null;
    quantity: number;
    price: string;
    line_total: string;
  }[];
};

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

async function requestError(response: Response): Promise<ApiError> {
  let message = `Сервер ответил ошибкой ${response.status}`;
  try {
    const body = await response.json();
    if (typeof body.detail === "string") message = body.detail;
  } catch {
    // Ответ мог оказаться пустым или не в формате JSON.
  }
  return new ApiError(message, response.status);
}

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
    throw await requestError(response);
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
    throw await requestError(response);
  }
  return response.json();
}

export async function fetchCategories(): Promise<Category[]> {
  const response = await fetch(`${API_URL}/categories`);
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function adminLogin(username: string, password: string): Promise<string> {
  const response = await fetch(`${API_URL}/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) throw await requestError(response);
  const result: { access_token: string } = await response.json();
  return result.access_token;
}

export async function clientLogin(phone: string, password: string): Promise<{ token: string; client: Client }> {
  const response = await fetch(`${API_URL}/client/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, password }) });
  if (!response.ok) throw await requestError(response);
  const result: { access_token: string; client: Client } = await response.json();
  return { token: result.access_token, client: result.client };
}

export async function validateClientSession(token: string): Promise<void> {
  const response = await fetch(`${API_URL}/client/me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw await requestError(response);
}

export async function fetchAdminClients(token: string, search = ""): Promise<Client[]> {
  const response = await fetch(`${API_URL}/admin/clients?search=${encodeURIComponent(search)}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function fetchAdminClient(token: string, id: number): Promise<Client> {
  const response = await fetch(`${API_URL}/admin/clients/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function fetchAdminClientOrders(token: string, id: number): Promise<AdminOrderSummary[]> {
  const response = await fetch(`${API_URL}/admin/clients/${id}/orders`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function createAdminClient(token: string, payload: Omit<Client, "id" | "created_at">): Promise<Client> {
  const response = await fetch(`${API_URL}/admin/clients`, { method: "POST", headers: adminHeaders(token), body: JSON.stringify(payload) });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function deleteAdminClient(token: string, id: number): Promise<void> {
  const response = await fetch(`${API_URL}/admin/clients/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw await requestError(response);
}

export async function fetchMyProfile(token: string): Promise<Client> {
  const response = await fetch(`${API_URL}/client/me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function fetchMyOrders(token: string): Promise<AdminOrderDetail[]> {
  const response = await fetch(`${API_URL}/client/orders`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function validateAdminSession(token: string): Promise<void> {
  const response = await fetch(`${API_URL}/admin/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw await requestError(response);
}

function adminHeaders(token: string): HeadersInit {
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}

export async function createProduct(token: string, product: ProductInput): Promise<Product> {
  const response = await fetch(`${API_URL}/products`, {
    method: "POST",
    headers: adminHeaders(token),
    body: JSON.stringify(product),
  });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function updateProduct(
  token: string,
  id: number,
  product: ProductInput,
): Promise<Product> {
  const response = await fetch(`${API_URL}/products/${id}`, {
    method: "PATCH",
    headers: adminHeaders(token),
    body: JSON.stringify(product),
  });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function deleteProduct(token: string, id: number): Promise<void> {
  const response = await fetch(`${API_URL}/products/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw await requestError(response);
}

export async function uploadProductImage(
  token: string,
  asset: ImagePickerAsset,
): Promise<string> {
  const formData = new FormData();
  if (Platform.OS === "web") {
    if (!asset.file) throw new Error("Не удалось прочитать выбранный файл в браузере.");
    formData.append("file", asset.file as unknown as Blob);
  } else {
    const extension = asset.mimeType === "image/png"
      ? "png"
      : asset.mimeType === "image/webp" ? "webp" : "jpg";
    const file = new File(asset.uri);
    formData.append(
      "file",
      file,
      asset.fileName || `product-image-${Date.now()}.${extension}`,
    );
  }

  const response = await fetch(`${API_URL}/admin/images`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (!response.ok) throw await requestError(response);
  const result: { image_url: string } = await response.json();
  return result.image_url;
}

export async function createOrder(
  clientName: string,
  phone: string,
  items: { product_id: number; quantity: number }[],
  idempotencyKey: string,
  token: string,
): Promise<OrderReceipt> {
  const response = await fetch(`${API_URL}/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ client_name: clientName, phone, items }),
  });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

function adminOrderHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

export async function fetchAdminOrders(
  token: string,
  options: { search?: string; status?: OrderStatus; limit?: number; offset?: number } = {},
): Promise<AdminOrderPage> {
  const params = new URLSearchParams();
  if (options.search?.trim()) params.set("search", options.search.trim());
  if (options.status) params.set("status", options.status);
  params.set("limit", String(options.limit ?? 25));
  params.set("offset", String(options.offset ?? 0));
  const response = await fetch(`${API_URL}/admin/orders?${params}`, {
    headers: adminOrderHeaders(token),
  });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function fetchAdminOrderCounts(token: string): Promise<{ new_count: number }> {
  const response = await fetch(`${API_URL}/admin/orders/counts`, {
    headers: adminOrderHeaders(token),
  });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function fetchAdminOrder(token: string, id: number): Promise<AdminOrderDetail> {
  const response = await fetch(`${API_URL}/admin/orders/${id}`, {
    headers: adminOrderHeaders(token),
  });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function changeAdminOrderStatus(
  token: string,
  id: number,
  status: OrderStatus,
): Promise<AdminOrderDetail> {
  const response = await fetch(`${API_URL}/admin/orders/${id}/status`, {
    method: "PATCH",
    headers: { ...adminOrderHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  if (!response.ok) throw await requestError(response);
  return response.json();
}

export async function downloadAdminOrderPdf(token: string, id: number): Promise<File | Blob> {
  const response = await fetch(`${API_URL}/admin/orders/${id}/pdf`, {
    headers: adminOrderHeaders(token),
  });
  if (!response.ok) throw await requestError(response);
  const filename = `order_${String(id).padStart(6, "0")}.pdf`;
  if (Platform.OS === "web") return response.blob();

  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  await file.write(new Uint8Array(await response.arrayBuffer()));
  return file;
}
