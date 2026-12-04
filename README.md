# ORBITA

ORBITA — приложение-каталог для склада: покупатель просматривает товары и отправляет заявку, администратор управляет каталогом и заявками. Сервер построен на FastAPI и SQLite, мобильное приложение — на React Native и Expo.

## Основная документация

Пошаговая инструкция по установке, настройке, запуску, резервному копированию, Cloudflare Tunnel и APK находится в [руководстве по установке и эксплуатации](docs/PROJECT_SETUP_GUIDE.md).

Для сборки Android APK можно также открыть [короткую инструкцию по EAS Build](BUILD_APK.md).

## Структура

- `backend/` — FastAPI API, SQLite (`backend/sklad.db`), изображения, PDF заявок.
- `mobile/` — приложение Expo/React Native и конфигурация EAS.
- `docs/PROJECT_SETUP_GUIDE.md` — полная инструкция для нового компьютера и ежедневной работы.

## Быстрый запуск в Windows PowerShell

В первом терминале:

```powershell
cd E:\sklad\backend
.\venv\Scripts\Activate.ps1  # если venv уже есть; иначе см. руководство
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Во втором терминале:

```powershell
cd E:\sklad\mobile
npm install
npx expo start
```

Серверная документация API: <http://127.0.0.1:8000/docs>. Перед первым запуском на новом компьютере настройте адрес API и переменные сервера согласно руководству. Не переносите рабочие `.env` в Git.
