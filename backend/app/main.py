"""Точка входа сервера. Запуск:  uvicorn app.main:app --reload --host 0.0.0.0"""
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models, schemas
from .database import BASE_DIR, Base, engine, get_db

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
