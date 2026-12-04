"""Схемы Pydantic = "форма" данных, которые ходят по сети (JSON).

Модели (models.py) описывают, как данные лежат в БД.
Схемы (этот файл) описывают, как данные выглядят для клиента.
Это разные вещи: например, клиенту не нужно знать внутренние поля.
"""
import re
from datetime import datetime
from decimal import Decimal
from typing import Literal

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
    stock_quantity: int
    category_id: int
    category_name: str


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=10000)
    price: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    unit: str = Field(default="шт", min_length=1, max_length=20)
    image_url: str | None = Field(default=None, max_length=300)
    in_stock: bool = True
    stock_quantity: int = Field(default=0, ge=0)
    category_id: int


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    price: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    unit: str | None = Field(default=None, min_length=1, max_length=20)
    image_url: str | None = Field(default=None, max_length=300)
    in_stock: bool | None = None
    stock_quantity: int | None = Field(default=None, ge=0)
    category_id: int | None = None

    @model_validator(mode="after")
    def reject_null_required_fields(self):
        required_fields = {
            "name", "description", "price", "unit", "in_stock", "category_id", "stock_quantity"
        }
        for field in required_fields & self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(f"Поле {field} не может быть пустым")
        return self


class AdminLoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=1024)


class ClientCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    phone: str = Field(min_length=7, max_length=50)
    address: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def normalize(self):
        self.name = self.name.strip()
        self.phone = self.phone.strip()
        self.address = self.address.strip()
        if not self.name or not self.address or not re.fullmatch(r"\+?[0-9() .-]{7,50}", self.phone) or sum(c.isdigit() for c in self.phone) < 7:
            raise ValueError("Укажите имя, адрес и корректный номер телефона")
        return self


class ClientLoginIn(BaseModel):
    phone: str = Field(min_length=7, max_length=50)
    password: str = Field(min_length=1, max_length=1024)


class ClientOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    phone: str
    address: str
    created_at: datetime


class AdminTokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class ClientTokenOut(AdminTokenOut):
    client: ClientOut


class ImageUploadOut(BaseModel):
    image_url: str


# ---------- Создание заказа (то, что присылает приложение) ----------

class OrderItemIn(BaseModel):
    product_id: int
    # gt (greater than) = "строго больше": количество должно быть больше 0.
    # le (less than or equal) = "меньше или равно": защита от опечатки 1000000.
    quantity: int = Field(gt=0, le=10000)


class OrderIn(BaseModel):
    # client_name используется приложением; shop_name оставлен для клиентов
    # старого API, которые уже отправляли это поле.
    client_name: str | None = Field(default=None, min_length=1, max_length=200)
    shop_name: str | None = Field(default=None, min_length=1, max_length=200)
    phone: str = Field(min_length=7, max_length=50)
    comment: str = Field(default="", max_length=2000)
    # Список не может быть пустым: заказ без товаров бессмысленен.
    items: list[OrderItemIn] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_order(self):
        client_name = (self.client_name or self.shop_name or "").strip()
        if not client_name:
            raise ValueError("Укажите имя клиента")
        self.client_name = client_name
        self.shop_name = client_name

        phone = self.phone.strip()
        if not re.fullmatch(r"\+?[0-9() .-]{7,50}", phone) or sum(ch.isdigit() for ch in phone) < 7:
            raise ValueError("Укажите корректный номер телефона")
        self.phone = phone

        product_ids = [item.product_id for item in self.items]
        if len(set(product_ids)) != len(product_ids):
            raise ValueError("Один товар не должен повторяться в списке")
        return self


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
    total_amount: Decimal = Decimal("0.00")
    email_sent: bool = False
    pdf_generated: bool = False
    notification_message: str = ""


class OrderDeliveryOut(BaseModel):
    order_id: int
    email_sent: bool
    pdf_generated: bool
    notification_message: str


class OrderAdminOut(BaseModel):
    id: int
    client_name: str
    phone: str
    created_at: datetime
    total_amount: Decimal
    email_sent: bool
    item_count: int
    status: Literal["new", "processing", "completed", "cancelled"]


class OrderPageOut(BaseModel):
    items: list[OrderAdminOut]
    total_count: int
    new_count: int


class OrderCountsOut(BaseModel):
    new_count: int


class OrderStatusUpdate(BaseModel):
    status: Literal["new", "processing", "completed", "cancelled"]


class OrderDetailItemOut(BaseModel):
    product_id: int
    product_name: str
    product_image_url: str | None
    quantity: int
    price: Decimal
    line_total: Decimal


class OrderDetailOut(BaseModel):
    id: int
    client_name: str
    phone: str
    comment: str
    created_at: datetime
    status: Literal["new", "processing", "completed", "cancelled"]
    email_sent: bool
    total_quantity: int
    total_amount: Decimal
    items: list[OrderDetailItemOut]
