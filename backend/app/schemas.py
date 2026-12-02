"""Схемы Pydantic = "форма" данных, которые ходят по сети (JSON).

Модели (models.py) описывают, как данные лежат в БД.
Схемы (этот файл) описывают, как данные выглядят для клиента.
Это разные вещи: например, клиенту не нужно знать внутренние поля.
"""
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator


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


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=10000)
    price: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    unit: str = Field(default="шт", min_length=1, max_length=20)
    image_url: str | None = Field(default=None, max_length=300)
    in_stock: bool = True
    category_id: int


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    price: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    unit: str | None = Field(default=None, min_length=1, max_length=20)
    image_url: str | None = Field(default=None, max_length=300)
    in_stock: bool | None = None
    category_id: int | None = None

    @model_validator(mode="after")
    def reject_null_required_fields(self):
        required_fields = {
            "name", "description", "price", "unit", "in_stock", "category_id"
        }
        for field in required_fields & self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(f"Поле {field} не может быть пустым")
        return self


class AdminLoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=1024)


class AdminTokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class ImageUploadOut(BaseModel):
    image_url: str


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
