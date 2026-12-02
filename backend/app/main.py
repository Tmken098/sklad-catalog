"""Точка входа сервера. Запуск:  uvicorn app.main:app --reload --host 0.0.0.0"""
import hmac

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models, schemas
from .database import BASE_DIR, Base, engine, get_db
from .image_storage import ImageUploadError, MAX_IMAGE_BYTES, store_image
from .security import (
    TOKEN_TTL_SECONDS,
    _settings,
    create_admin_token,
    require_admin,
    verify_password,
)

# Создаёт таблицы в sklad.db, если их ещё нет. (Позже заменим на миграции
# Alembic, но для старта этого достаточно.)
Base.metadata.create_all(engine)

app = FastAPI(title="Склад: каталог и заявки")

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




@app.post("/orders", response_model=schemas.OrderOut, status_code=201)
def create_order(data: schemas.OrderIn, db: Session = Depends(get_db)):
    """Принять заявку от магазина.

    Важно: цену берём из БД, а НЕ из запроса. Иначе любой смог бы прислать
    "цена: 1" и получить товар за копейку. Клиенту доверять нельзя.
    """
    order = models.Order(
        shop_name=data.shop_name, phone=data.phone, comment=data.comment
    )
    for item in data.items:
        product = db.get(models.Product, item.product_id)
        if product is None:
            raise HTTPException(
                status_code=400, detail=f"Товар {item.product_id} не найден"
            )
        order.items.append(
            models.OrderItem(
                product_id=product.id,
                quantity=item.quantity,
                product_name=product.name,  # копия на момент заказа
                price=product.price,
            )
        )
    db.add(order)
    db.commit()  # только здесь данные реально записываются в файл
    db.refresh(order)  # подтягиваем id и дату, которые присвоила БД
    # TODO следующий шаг: сформировать PDF и отправить в Telegram/почту.
    return order
