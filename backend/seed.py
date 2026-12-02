"""Наполняет БД тестовыми данными, чтобы было что показывать в приложении.

Запуск (из папки backend):  python seed.py

Можно запускать сколько угодно раз. Скрипт:
  - добавляет категории и товары, которых ещё нет (проверка по названию);
  - ставит картинку товарам, у которых её ещё нет;
  - НЕ трогает цены и описания существующих товаров, чтобы не затереть
    то, что вы поменяли руками.
"""
from sqlalchemy import select

from app import models
from app.database import Base, SessionLocal, engine

Base.metadata.create_all(engine)

# (название, описание, цена, единица, файл картинки из static/images)
DATA = {
    "Уборка": [
        ("Ведро пластиковое 10 л", "Прочное ведро с ручкой", 180, "шт", "bucket.jpg"),
        ("Швабра с отжимом", "Телескопическая ручка", 650, "шт", "mop.jpg"),
        ("Перчатки резиновые", "Размер M, пара", 60, "пара", "gloves.jpg"),
    ],
    "Посуда": [
        ("Кастрюля 3 л", "Нержавеющая сталь", 1200, "шт", "pot.jpg"),
        ("Набор ложек (6 шт)", "Нержавеющая сталь", 250, "упак", "spoons.jpg"),
    ],
    "Бытовая химия": [
        ("Мыло хозяйственное 200 г", "Классическое, 72%", 45, "шт", "soap.jpg"),
        ("Стиральный порошок 3 кг", "Автомат, универсальный", 520, "упак", "powder.jpg"),
    ],
}

added = updated = 0
with SessionLocal() as db:
    for cat_name, products in DATA.items():
        category = db.scalar(select(models.Category).where(models.Category.name == cat_name))
        if category is None:
            category = models.Category(name=cat_name)
            db.add(category)
        for name, description, price, unit, image in products:
            product = db.scalar(select(models.Product).where(models.Product.name == name))
            image_url = f"/static/images/{image}"
            if product is None:
                category.products.append(models.Product(
                    name=name, description=description, price=price,
                    unit=unit, image_url=image_url,
                ))
                added += 1
            elif product.image_url is None:
                product.image_url = image_url
                updated += 1
    db.commit()

print(f"Готово: добавлено товаров {added}, картинка проставлена у {updated}.")
