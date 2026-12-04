"""Модели = описание таблиц БД в виде Python-классов.

Схема:
  Category 1 ──< Product          (в категории много товаров)
  Order    1 ──< OrderItem >── 1 Product   (в заказе много позиций)
"""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class Category(Base):
    __tablename__ = "categories"  # имя таблицы в БД

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)

    # relationship - "удобная ссылка": category.products даст список товаров.
    # В самой таблице такого столбца нет, это только для Python.
    products: Mapped[list["Product"]] = relationship(back_populates="category")


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    # Numeric(10, 2): всего 10 цифр, из них 2 после запятой. Для денег НЕЛЬЗЯ
    # использовать float: 0.1 + 0.2 у него даёт 0.30000000000000004.
    price: Mapped[float] = mapped_column(Numeric(10, 2))
    unit: Mapped[str] = mapped_column(String(20), default="шт")  # шт, упак, кг...
    image_url: Mapped[str | None] = mapped_column(String(300), default=None)
    in_stock: Mapped[bool] = mapped_column(default=True)  # есть ли на складе
    stock_quantity: Mapped[int] = mapped_column(default=1, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # ForeignKey (внешний ключ) = "ссылка на строку в другой таблице".
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))

    category: Mapped[Category] = relationship(back_populates="products")

    @property
    def category_name(self) -> str:
        return self.category.name


class Order(Base):
    """Заявка от магазина. Без аккаунтов: просто название и телефон."""

    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    client_id: Mapped[int | None] = mapped_column(ForeignKey("clients.id"), nullable=True)
    shop_name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str] = mapped_column(String(50))
    comment: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="new")  # new / done
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)
    # Ключ нужен, чтобы повторная отправка от клиента не создала дубликат.
    idempotency_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    request_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    email_sent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    client_name_search: Mapped[str | None] = mapped_column(String(200), nullable=True)
    phone_search: Mapped[str | None] = mapped_column(String(50), nullable=True)
    pdf_path: Mapped[str | None] = mapped_column(String(500), nullable=True)

    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order", cascade="all, delete-orphan"
    )
    client: Mapped["Client | None"] = relationship(back_populates="orders")


Index("ix_orders_idempotency_key", Order.idempotency_key, unique=True)


class OrderItem(Base):
    """Одна строка заказа: какой товар и сколько штук."""

    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"))
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    quantity: Mapped[int]
    # Копии на момент заказа: если дядя потом поменяет цену или название,
    # старые заказы должны остаться такими, какими их увидел покупатель.
    product_name: Mapped[str] = mapped_column(String(200))
    price: Mapped[float] = mapped_column(Numeric(10, 2))

    order: Mapped[Order] = relationship(back_populates="items")
    product: Mapped[Product] = relationship()


class Client(Base):
    __tablename__ = "clients"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    phone_normalized: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    address: Mapped[str] = mapped_column(Text)
    password_hash: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    orders: Mapped[list[Order]] = relationship(back_populates="client")
