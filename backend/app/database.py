"""Подключение к базе данных.

Идея: у нас есть один файл sklad.db (SQLite). Чтобы работать с ним,
нужны три вещи:
  1. engine         - "мотор", который умеет разговаривать с файлом БД;
  2. SessionLocal   - фабрика сессий (сессия = один "разговор" с БД:
                      открыли, сделали запросы, закрыли);
  3. Base           - базовый класс, от которого наследуются все наши модели.
"""
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

# Файл БД лежит в папке backend/, рядом с папкой app/.
BASE_DIR = Path(__file__).resolve().parent.parent
DATABASE_URL = f"sqlite:///{BASE_DIR / 'sklad.db'}"

# check_same_thread=False нужен только для SQLite: FastAPI может обрабатывать
# запросы в разных потоках, а SQLite по умолчанию это запрещает.
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})

SessionLocal = sessionmaker(bind=engine, autoflush=False)


class Base(DeclarativeBase):
    """Все модели (таблицы) наследуются от этого класса."""


def get_db():
    """Зависимость (dependency) FastAPI: выдаёт сессию на время одного запроса.

    yield работает как "выдать и подождать": запрос использует сессию,
    а после ответа выполняется блок finally и сессия закрывается.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
