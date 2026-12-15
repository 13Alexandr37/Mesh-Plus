# MESH+ Android (автономный APK)

Нативная Android-оболочка MESH+. Внутри APK работает Node.js (nodejs-mobile),
который поднимает встроенный клиент и `server.js` на
`127.0.0.1:8787`, а WebView открывает этот локальный адрес.

## Две сборки

| Сборка   | Android | Пакет                   | Архитектуры                  | Имя          |
|----------|---------|-------------------------|------------------------------|--------------|
| `modern` | 8.0+    | `ru.meshplus.app`       | arm64-v8a                    | MESH+        |
| `legacy` | 5.0+    | `ru.meshplus.app.legacy`| arm64-v8a, armeabi-v7a       | MESH+ Legacy |

`legacy` ставится отдельным приложением и может стоять одновременно с `modern`.

## Состав

- `app/src/main/assets/nodejs-project/` — веб-клиент + backend + node_modules.
  - `server.js` — транспилированная под Node 12 версия серверного кода.
  - `main.js` — полифиллы `fetch`/`AbortController`, материализация `.env`
    из `env.txt` и запуск сервера.
- `app/src/main/java/ru/meshplus/app/MainActivity.java` — WebView, автозапуск
  Node, обработка OAuth deep link `dnevnik-mes://oauth2redirect`, проверка
  версии Android System WebView.
- `app/libnode/` — заголовки и `libnode.so` (arm64-v8a + armeabi-v7a).

## Сборка из корня монорепозитория

```bash
export JAVA_HOME="/path/to/jdk-17"
export ANDROID_HOME="/path/to/android-sdk"
export GRADLE="/path/to/gradle-8.7/bin/gradle" # если gradle не в PATH
cd android
./build.sh
```

Скрипт синхронизирует необходимые клиентские ресурсы из `macOS/Resources/Server`
и транспилирует backend под Node.js 12. Файл `env.txt` остаётся безопасным
шаблоном; локальный `.env` при сборке не используется.

APK:

- `app/build/outputs/apk/modern/debug/app-modern-debug.apk`
- `app/build/outputs/apk/legacy/debug/app-legacy-debug.apk`

## Требования

- JDK 17
- Android SDK: platform 34, build-tools 34.0.0, NDK 26.1.10909125, CMake 3.22.1
- Node.js + npx (для esbuild)

## Ограничения

- Только ARM (`arm64-v8a` и `armeabi-v7a`); x86 не поддерживается.
- Node 12 (nodejs-mobile) — старый рантайм; TLS работает через обновлённый
  `cacert.pem`.
- Текущие APK для скачивания подписаны Android debug-ключом и предназначены
  для тестирования, не для production-обновлений.
- Для `legacy` нужен обновлённый Android System WebView на базе **Chrome 80+**.
  На Android 5 максимальная доступная версия WebView — Chrome 95. Со стоковым
  WebView (Chromium 37) интерфейс работать не будет — приложение покажет
  предложение обновиться.
- OAuth-вход: ссылка открывается во внешнем браузере, после входа mos.ru
  возвращает в приложение через `dnevnik-mes://`.
- Сессия находится во внутреннем каталоге приложения Android и не отправляется
  на сторонний сервер.
