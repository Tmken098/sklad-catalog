"""Административная авторизация без хранения учётных данных в коде."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

TOKEN_TTL_SECONDS = 8 * 60 * 60
PBKDF2_ITERATIONS = 600_000
_bearer = HTTPBearer(auto_error=False)


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _settings() -> tuple[str, str, bytes]:
    username = os.getenv("ADMIN_USERNAME", "").strip()
    password_hash = os.getenv("ADMIN_PASSWORD_HASH", "")
    secret = os.getenv("ADMIN_TOKEN_SECRET", "")
    if not username or not password_hash or len(secret) < 32:
        raise HTTPException(
            status_code=503,
            detail="Административный вход не настроен на сервере",
        )
    signing_key = hmac.new(
        secret.encode("utf-8"), password_hash.encode("utf-8"), hashlib.sha256
    ).digest()
    return username, password_hash, signing_key


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        scheme, rounds, salt_hex, digest_hex = encoded.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(rounds)
        if iterations < PBKDF2_ITERATIONS or iterations > 2_000_000:
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def create_admin_token(username: str, secret: bytes) -> str:
    return create_token(username, "admin", secret)


def create_token(subject: str, role: str, secret: bytes) -> str:
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64url(json.dumps(
        {"sub": subject, "role": role, "exp": int(time.time()) + TOKEN_TTL_SECONDS},
        separators=(",", ":"),
    ).encode())
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = _b64url(hmac.new(secret, signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{signature}"


def require_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> str:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Требуется вход администратора")
    username, _password_hash, secret = _settings()
    try:
        if len(credentials.credentials) > 4096:
            raise ValueError("Token is too large")
        header_part, payload_part, signature_part = credentials.credentials.split(".", 2)
        padded_header = header_part + "=" * (-len(header_part) % 4)
        header = json.loads(base64.urlsafe_b64decode(padded_header))
        if not isinstance(header, dict) or header != {"alg": "HS256", "typ": "JWT"}:
            raise ValueError("Invalid token header")
        signing_input = f"{header_part}.{payload_part}".encode("ascii")
        expected = _b64url(hmac.new(secret, signing_input, hashlib.sha256).digest())
        if not hmac.compare_digest(signature_part, expected):
            raise ValueError("Invalid signature")
        padded = payload_part + "=" * (-len(payload_part) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded))
        if not isinstance(payload, dict):
            raise ValueError("Invalid claims")
        if payload.get("sub") != username or payload.get("role") != "admin":
            raise ValueError("Invalid subject")
        if int(payload.get("exp", 0)) <= int(time.time()):
            raise ValueError("Expired token")
    except (ValueError, TypeError, json.JSONDecodeError, UnicodeDecodeError):
        raise HTTPException(status_code=401, detail="Сессия истекла или недействительна") from None
    return username


def _decode_token(token: str, expected_role: str) -> dict:
    _username, _password_hash, secret = _settings()
    try:
        if len(token) > 4096:
            raise ValueError()
        header_part, payload_part, signature_part = token.split(".", 2)
        header = json.loads(base64.urlsafe_b64decode(header_part + "=" * (-len(header_part) % 4)))
        if header != {"alg": "HS256", "typ": "JWT"}:
            raise ValueError()
        expected = _b64url(hmac.new(secret, f"{header_part}.{payload_part}".encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(signature_part, expected):
            raise ValueError()
        payload = json.loads(base64.urlsafe_b64decode(payload_part + "=" * (-len(payload_part) % 4)))
        if payload.get("role") != expected_role or int(payload.get("exp", 0)) <= int(time.time()):
            raise ValueError()
        return payload
    except (ValueError, TypeError, json.JSONDecodeError, UnicodeDecodeError, AttributeError):
        raise HTTPException(status_code=401, detail="Сессия истекла или недействительна") from None


def require_client(credentials: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> int:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Требуется вход клиента")
    try:
        return int(_decode_token(credentials.credentials, "client")["sub"])
    except (KeyError, ValueError):
        raise HTTPException(status_code=401, detail="Сессия истекла или недействительна") from None


def require_order_user(credentials: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> tuple[str, int | str]:
    """Orders can be submitted by an authenticated client or by the admin."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Войдите, чтобы оформить заявку")
    try:
        claims = _decode_token(credentials.credentials, "client")
        return "client", int(claims["sub"])
    except (HTTPException, KeyError, ValueError):
        pass
    claims = _decode_token(credentials.credentials, "admin")
    username, _password_hash, _secret = _settings()
    if not hmac.compare_digest(str(claims.get("sub", "")), username):
        raise HTTPException(status_code=401, detail="Сессия истекла или недействительна")
    return "admin", username
