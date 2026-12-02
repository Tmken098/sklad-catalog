"""Точка входа сервера. Запуск:  uvicorn app.main:app --reload --host 0.0.0.0"""
import hashlib
import hmac
import json
import logging
from decimal import Decimal

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import models, schemas
from .database import BASE_DIR, Base, engine, get_db
from .image_storage import ImageUploadError, MAX_IMAGE_BYTES, store_image
from .order_delivery import DeliveryConfigurationError, generate_order_pdf, send_order_email
from .security import (
    TOKEN_TTL_SECONDS,
    _settings,
    create_admin_token,
    require_admin,
    verify_password,
)

def migrate_order_schema(database_engine=engine):
    """Create missing tables and add the new order metadata to existing SQLite files."""
    Base.metadata.create_all(database_engine)
    with database_engine.begin() as connection:
        order_columns = {
            column["name"] for column in inspect(connection).get_columns("orders")
        }
        if "idempotency_key" not in order_columns:
            connection.execute(text("ALTER TABLE orders ADD COLUMN idempotency_key VARCHAR(100)"))
        if "request_hash" not in order_columns:
            connection.execute(text("ALTER TABLE orders ADD COLUMN request_hash VARCHAR(64)"))
        if "email_sent" not in order_columns:
            connection.execute(text("ALTER TABLE orders ADD COLUMN email_sent BOOLEAN NOT NULL DEFAULT 0"))
        connection.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_orders_idempotency_key "
            "ON orders (idempotency_key)"
        ))


# Существующие заказы сохраняются, таблица расширяется без удаления данных.
migrate_order_schema()

app = FastAPI(title="Склад: каталог и заявки")
logger = logging.getLogger(__name__)

# CORS (Cross-Origin Resource Sharing) - правило браузера: страница с одного
# адреса не может обращаться к API на другом, пока сервер явно не разрешит.
# Нужно для веб-версии Expo. Мобильному APK это не требуется.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # на старте разрешаем всем; перед боем сузим
    allow_methods=["*"],
    allow_headers=["*"],
)


# Раздача файлов (фото товаров). Всё, что лежит в папке backend/static,
# становится доступно по адресу /static/..., например:
#   backend/static/images/bucket.jpg  ->  http://сервер:8000/static/images/bucket.jpg
# В базе у товара хранится только путь "/static/images/bucket.jpg", а само
# фото живёт файлом на диске: хранить картинки внутри БД неудобно и медленно.
STATIC_DIR = BASE_DIR / "static"
(STATIC_DIR / "images").mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/categories", response_model=list[schemas.CategoryOut])
def list_categories(db: Session = Depends(get_db)):
    """Список всех категорий."""
    return db.scalars(select(models.Category).order_by(models.Category.name)).all()


@app.get("/products", response_model=list[schemas.ProductOut])
def list_products(
    category_id: int | None = None,  # необязательный фильтр: /products?category_id=2
    search: str | None = None,  # поиск по названию: /products?search=вед
    db: Session = Depends(get_db),
):
    """Список товаров с необязательным фильтром и поиском."""
    query = select(models.Product).order_by(models.Product.name)
    if category_id is not None:
        query = query.where(models.Product.category_id == category_id)
    products = db.scalars(query).all()
    if search:
        # Ищем в Python, а не в SQL: SQLite не умеет игнорировать регистр
        # у кириллицы (ilike работает только для латиницы). casefold() -
        # "умный" lower(), который понимает все языки.
        needle = search.casefold()
        products = [p for p in products if needle in p.name.casefold()]
    return products


@app.get("/products/{product_id}", response_model=schemas.ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db)):
    """Один товар по id."""
    product = db.get(models.Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Товар не найден")
    return product


@app.post("/admin/login", response_model=schemas.AdminTokenOut)
def admin_login(data: schemas.AdminLoginIn):
    """Проверить учётные данные администратора и выдать короткую сессию."""
    username, password_hash, secret = _settings()
    password_valid = verify_password(data.password, password_hash)
    username_valid = hmac.compare_digest(
        data.username.encode("utf-8"), username.encode("utf-8")
    )
    if not (password_valid and username_valid):
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")
    return schemas.AdminTokenOut(
        access_token=create_admin_token(username, secret),
        expires_in=TOKEN_TTL_SECONDS,
    )


@app.get("/admin/me")
def admin_session(username: str = Depends(require_admin)):
    """Подтвердить, что сохранённая сессия администратора ещё действительна."""
    return {"username": username, "role": "admin"}


@app.post("/admin/images", response_model=schemas.ImageUploadOut, status_code=201)
def upload_product_image(
    file: UploadFile = File(...),
    _admin: str = Depends(require_admin),
):
    """Принять одно изображение multipart/form-data только от администратора."""
    data = bytearray()
    try:
        while chunk := file.file.read(64 * 1024):
            if len(data) + len(chunk) > MAX_IMAGE_BYTES:
                raise HTTPException(status_code=413, detail="Максимальный размер изображения — 8 МБ")
            data.extend(chunk)
        image_url = store_image(bytes(data))
        return schemas.ImageUploadOut(image_url=image_url)
    except ImageUploadError as error:
        raise HTTPException(status_code=error.status_code, detail=str(error)) from error
    finally:
        file.file.close()


@app.post("/products", response_model=schemas.ProductOut, status_code=201)
def create_product(
    data: schemas.ProductCreate,
    db: Session = Depends(get_db),
    _admin: str = Depends(require_admin),
):
    if db.get(models.Category, data.category_id) is None:
        raise HTTPException(status_code=400, detail="Категория не найдена")
    product = models.Product(**data.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return product


@app.patch("/products/{product_id}", response_model=schemas.ProductOut)
def update_product(
    product_id: int,
    data: schemas.ProductUpdate,
    db: Session = Depends(get_db),
    _admin: str = Depends(require_admin),
):
    product = db.get(models.Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Товар не найден")
    updates = data.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="Нет изменений для сохранения")
    category_id = updates.get("category_id")
    if category_id is not None and db.get(models.Category, category_id) is None:
        raise HTTPException(status_code=400, detail="Категория не найдена")
    for field, value in updates.items():
        setattr(product, field, value)
    db.commit()
    db.refresh(product)
    return product


@app.delete("/products/{product_id}", status_code=204)
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    _admin: str = Depends(require_admin),
):
    product = db.get(models.Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Товар не найден")
    order_item_id = db.scalar(
        select(models.OrderItem.id)
        .where(models.OrderItem.product_id == product_id)
        .limit(1)
    )
    if order_item_id is not None:
        raise HTTPException(
            status_code=409,
            detail="Нельзя удалить товар, который уже входит в заявку",
        )
    db.delete(product)
    db.commit()




def _order_total(order: models.Order) -> Decimal:
    return sum(
        (Decimal(item.price) * item.quantity for item in order.items),
        start=Decimal("0.00"),
    )


def _order_response(
    order: models.Order,
    *,
    pdf_generated: bool,
    notification_message: str,
) -> schemas.OrderOut:
    return schemas.OrderOut(
        id=order.id,
        shop_name=order.shop_name,
        phone=order.phone,
        comment=order.comment,
        status=order.status,
        items=order.items,
        total_amount=_order_total(order),
        email_sent=order.email_sent,
        pdf_generated=pdf_generated,
        notification_message=notification_message,
    )


def _deliver_order_pdf(
    order: models.Order, db: Session, *, resend: bool = False
) -> tuple[bool, bool, str]:
    if order.email_sent and not resend:
        return True, True, "PDF уже отправлен администратору."
    try:
        pdf_data = generate_order_pdf(order)
    except Exception:
        logger.exception("PDF generation failed for order %s", order.id)
        return False, False, "Заявка сохранена, но PDF не удалось сформировать. Администратор может повторить отправку."
    try:
        send_order_email(order, pdf_data)
        order.email_sent = True
        db.commit()
        return True, True, "PDF отправлен администратору."
    except DeliveryConfigurationError:
        db.rollback()
        logger.warning("Email is not configured for order %s", order.id)
        return True, False, "Заявка сохранена, но отправка PDF на почту не настроена."
    except Exception:
        db.rollback()
        logger.exception("Email delivery failed for order %s", order.id)
        return True, False, "Заявка сохранена, но отправить PDF на почту не удалось. Администратор может повторить отправку."


def _request_hash(data: schemas.OrderIn) -> str:
    payload = {
        "client_name": data.client_name,
        "phone": data.phone,
        "comment": data.comment,
        "items": [item.model_dump() for item in data.items],
    }
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


@app.post("/orders", response_model=schemas.OrderOut, status_code=201)
def create_order(
    data: schemas.OrderIn,
    db: Session = Depends(get_db),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    """Сохранить заявку с ценами из БД, затем сформировать PDF и отправить почту."""
    if idempotency_key is not None:
        idempotency_key = idempotency_key.strip()
        if not idempotency_key or len(idempotency_key) > 100:
            raise HTTPException(status_code=400, detail="Некорректный ключ заявки")
        existing = db.scalar(select(models.Order).where(
            models.Order.idempotency_key == idempotency_key
        ))
        if existing is not None:
            if existing.request_hash != _request_hash(data):
                raise HTTPException(
                    status_code=409,
                    detail="Ключ уже использован для другой заявки. Откройте оформление заново.",
                )
            pdf_generated, _sent, message = _deliver_order_pdf(existing, db)
            return _order_response(existing, pdf_generated=pdf_generated, notification_message=message)

    products = {
        product.id: product
        for product in db.scalars(select(models.Product).where(
            models.Product.id.in_([item.product_id for item in data.items])
        )).all()
    }
    missing = [item.product_id for item in data.items if item.product_id not in products]
    if missing:
        raise HTTPException(status_code=400, detail=f"Товар {missing[0]} не найден")

    order = models.Order(
        shop_name=data.client_name or data.shop_name or "",
        phone=data.phone,
        comment=data.comment,
        idempotency_key=idempotency_key,
        request_hash=_request_hash(data) if idempotency_key else None,
    )
    for requested_item in data.items:
        product = products[requested_item.product_id]
        order.items.append(models.OrderItem(
            product_id=product.id,
            quantity=requested_item.quantity,
            product_name=product.name,
            price=product.price,
        ))
    db.add(order)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if idempotency_key:
            existing = db.scalar(select(models.Order).where(
                models.Order.idempotency_key == idempotency_key
            ))
            if existing is not None and existing.request_hash == _request_hash(data):
                pdf_generated, _sent, message = _deliver_order_pdf(existing, db)
                return _order_response(existing, pdf_generated=pdf_generated, notification_message=message)
        raise HTTPException(status_code=409, detail="Не удалось сохранить заявку. Повторите попытку.")

    db.refresh(order)
    pdf_generated, _sent, message = _deliver_order_pdf(order, db)
    return _order_response(order, pdf_generated=pdf_generated, notification_message=message)


@app.get("/admin/orders", response_model=list[schemas.OrderAdminOut])
def list_admin_orders(
    db: Session = Depends(get_db),
    _admin: str = Depends(require_admin),
):
    orders = db.scalars(select(models.Order).order_by(models.Order.created_at.desc())).all()
    return [schemas.OrderAdminOut(
        id=order.id,
        client_name=order.shop_name,
        phone=order.phone,
        created_at=order.created_at,
        total_amount=_order_total(order),
        email_sent=order.email_sent,
    ) for order in orders]


@app.post("/admin/orders/{order_id}/send-email", response_model=schemas.OrderDeliveryOut)
def resend_order_email(
    order_id: int,
    db: Session = Depends(get_db),
    _admin: str = Depends(require_admin),
):
    order = db.get(models.Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Заявка не найдена")
    pdf_generated, sent, message = _deliver_order_pdf(order, db, resend=True)
    return schemas.OrderDeliveryOut(
        order_id=order.id,
        email_sent=sent,
        pdf_generated=pdf_generated,
        notification_message=message,
    )
