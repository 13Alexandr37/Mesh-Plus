<div align="center">
  <img src="assets/mesh-plus-logo.svg" alt="MESH+" width="420">
  <p><strong>MESH+ — приложения для Android и macOS</strong></p>
  <p>Оценки, расписание и домашние задания из МЭШ — в спокойном интерфейсе.</p>
  <p>
    <a href="https://github.com/13Alexandr37/Mesh-Plus/releases">Скачать приложения</a> ·
    <a href="#исходный-код">Исходный код</a> ·
    <a href="SECURITY.md">Безопасность</a>
  </p>
</div>

---

## Скачать

| Приложение | Совместимость | Загрузка |
|---|---|---|
| **MESH+ Modern** | Android 8+, ARM64 | [APK](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Android-Modern-1.0.apk) |
| **MESH+ Legacy** | Android 5+, ARM64/ARMv7 | [APK](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Android-Legacy-1.0.apk) |
| **MESH+ для macOS** | macOS 13+, Apple Silicon и Intel | [Универсальная сборка](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-macOS-universal.zip) |

Все версии и контрольные суммы — во вкладке [Releases](https://github.com/13Alexandr37/Mesh-Plus/releases).

> **Важно о текущих сборках:** Android APK подписаны стандартным debug-ключом и предназначены для тестирования. macOS-приложение ad-hoc подписано, но не нотарифицировано Apple; при первом запуске используй контекстное меню **Открыть**.

## Возможности

- Оценки, средний балл, расписание и домашние задания из МЭШ.
- Главные экраны Expressive, Bento, «План на день» и «Спокойный обзор».
- ЦДЗ, контрольные, рейтинг класса, посещаемость и аналитика.
- Отдельный раздел «Москвёнок».
- OAuth/QR-вход; локальный сервер привязан только к `127.0.0.1`.
- Android работает автономно: Node.js запускается внутри приложения.
- macOS использует нативное окно WebKit, компактную панель и системный OAuth-возврат.

## Исходный код

В репозитории только две программы:

- [`android/`](android/) — Android WebView-приложение и встроенный Node.js.
- [`macOS/`](macOS/) — нативная оболочка и необходимые ресурсы MESH+ внутри приложения.

Веб-клиент не публикуется как отдельный сайт; его файлы находятся только во
встроенных ресурсах приложений, где они нужны для автономной работы.

## Сборка

### macOS

Нужны Xcode Command Line Tools и Node.js 18+ (Node встраивается в `.app`):

```bash
./macOS/build-macos-app.sh
open "macOS/build/MESH+.app"
```

### Android

Нужны JDK 17, Android SDK 34, Build Tools 34.0.0, NDK 26.1.10909125,
CMake 3.22.1, Node.js и Gradle 8.7. Укажи `JAVA_HOME`, `ANDROID_HOME` и при
необходимости `GRADLE`, затем:

```bash
cd android
./build.sh
```

APK появятся в `app/build/outputs/apk/modern/debug/` и
`app/build/outputs/apk/legacy/debug/`. Для production-обновлений нужна отдельная
защищённая Android release-ключ-пара.

## Приватность

- `.env`, OAuth-секреты и файлы сессий исключены из репозитория и релизов.
- macOS хранит сессию в `~/Library/Application Support/MESH+`.
- Android хранит данные во внутреннем каталоге приложения.
- Не вставляй токены и персональные данные в публичные Issues.

MESH+ — неофициальный проект сообщества; он не связан с mos.ru и не одобрен
Московской электронной школой. Доступность функций зависит от API МЭШ.

## Лицензия

Исходный код MESH+ распространяется по [MIT](LICENSE). Сторонние библиотеки,
Node.js и Android `libnode` сохраняют собственные лицензии.
