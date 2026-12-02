// Динамическая настройка приложения.
//
// app.json - это "статичный" файл: в нём можно написать только готовые
// значения. А нам нужно, чтобы одна настройка зависела от типа сборки:
//
//   тестовая сборка (preview)  - можно ходить на сервер по обычному http://
//                                (например, на ноутбук по Wi-Fi);
//   боевая сборка (production) - только https:// (защищённое соединение).
//
// Поэтому есть второй файл, app.config.js. Это обычный JavaScript: Expo
// запускает функцию ниже, передаёт ей содержимое app.json (в переменной
// config) и берёт то, что функция вернёт.
//
// Тип сборки приходит через переменную окружения ALLOW_HTTP, которую мы
// задаём в eas.json отдельно для каждого профиля сборки.

module.exports = ({ config }) => ({
  // "...config" = "скопируй сюда всё из app.json" (аналог **dict в Python).
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    "expo-secure-store",
    "expo-sharing",
    [
      "expo-image-picker",
      {
        photosPermission: "Разрешите выбрать фотографию для карточки товара.",
        cameraPermission: false,
        microphonePermission: false,
      },
    ],
    [
      // Плагин expo-build-properties правит настройки Android-проекта.
      // usesCleartextTraffic = "разрешить незащищённый http://".
      // По умолчанию Android в собранных APK его БЛОКИРУЕТ, и приложение
      // молча не сможет достучаться до сервера.
      "expo-build-properties",
      { android: { usesCleartextTraffic: process.env.ALLOW_HTTP === "1" } },
    ],
  ],
});
