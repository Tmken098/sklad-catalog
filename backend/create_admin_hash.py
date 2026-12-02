"""Создаёт хеш пароля для переменной ADMIN_PASSWORD_HASH."""

from getpass import getpass

from app.security import hash_password


password = getpass("Пароль администратора: ")
confirmation = getpass("Повторите пароль: ")
if len(password) < 12:
    raise SystemExit("Пароль должен содержать не менее 12 символов.")
if password != confirmation:
    raise SystemExit("Пароли не совпадают.")
print("ADMIN_PASSWORD_HASH=" + hash_password(password))
