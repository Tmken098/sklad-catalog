"""Схемы Pydantic = "форма" данных, которые ходят по сети (JSON).

Модели (models.py) описывают, как данные лежат в БД.
Схемы (этот файл) описывают, как данные выглядят для клиента.
Это разные вещи: например, клиенту не нужно знать внутренние поля.
"""
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class CategoryOut(BaseModel):
    # from_attributes=True разрешает строить схему прямо из объекта SQLAlchemy.
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str
    price: Decimal
    unit: str
    image_url: str | None
    in_stock: bool
    category_id: int


# ---------- Создание заказа (то, что присылает приложение) ----------

class OrderItemIn(BaseModel):
    product_id: int
    # gt (greater than) = "строго больше": количество должно быть больше 0.
    # le (less than or equal) = "меньше или равно": защита от опечатки 1000000.
    quantity: int = Field(gt=0, le=10000)


class OrderIn(BaseModel):
    # min_length (минимальная длина) не даёт отправить пустое имя.
    shop_name: str = Field(min_length=1, max_length=200)
    phone: str = Field(min_length=5, max_length=50)
    comment: str = Field(default="", max_length=2000)
    # Список не может быть пустым: заказ без товаров бессмысленен.
    items: list[OrderItemIn] = Field(min_length=1)


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    product_id: int
    product_name: str
    quantity: int
    price: Decimal


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    shop_name: str
    phone: str
    comment: str
    status: str
    items: list[OrderItemOut]
