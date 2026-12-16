<div align="center">
  <img src="assets/mesh-plus-logo.svg" alt="MESH+" width="420">
  <p><strong>MESH+ — приложения для Android, macOS и Linux</strong></p>
  <p>Оценки, расписание и домашние задания из МЭШ — в спокойном интерфейсе.</p>
  <p>
    <a href="https://github.com/13Alexandr37/Mesh-Plus/releases">Скачать приложения</a> ·
    <a href="#linux">Linux</a> ·
    <a href="#исходный-код">Исходный код</a> ·
    <a href="SECURITY.md">Безопасность</a>
  </p>
</div>

---

## Как выглядит MESH+

| На компьютере | На телефоне |
|---|---|
| <img src="screenshots/computer.png" alt="Окно MESH+ на компьютере" width="100%"> | <img src="screenshots/phone.png" alt="Мобильный экран MESH+" width="100%"> |

Показан встроенный демонстрационный режим MESH+ с вымышленными данными:
реальные ученики, оценки и школы в скриншотах не используются.

## Скачать

| Приложение | Совместимость | Загрузка |
|---|---|---|
| **MESH+ Modern** | Android 8+, ARM64 | [APK](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Android-Modern-1.0.apk) |
| **MESH+ Legacy** | Android 5+, ARM64/ARMv7 | [APK](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Android-Legacy-1.0.apk) |
| **MESH+ для macOS** | macOS 13+, Apple Silicon и Intel | [Универсальная сборка](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-macOS-universal.zip) |
| **MESH+ для Ubuntu / Debian (amd64)** | Ubuntu 20.04+, Debian 11+ | [DEB](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/mesh-plus_1.0.0_amd64.deb) |
| **MESH+ для Ubuntu / Debian (ARM64)** | ARM64 | [DEB](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/mesh-plus_1.0.0_arm64.deb) |
| **MESH+ для любых Linux x64** | Любой дистрибутив, x86_64 | [Универсальный TAR.GZ](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Linux-x64-1.0.tar.gz) |
| **MESH+ для любых Linux ARM64** | Любой дистрибутив, aarch64 | [Универсальный TAR.GZ](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Linux-arm64-1.0.tar.gz) |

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
- Linux открывает локальное приложение в браузере; Node.js уже включён в пакет.

## Исходный код

В репозитории исходники приложений для трёх платформ:

- [`android/`](android/) — Android WebView-приложение и встроенный Node.js.
- [`macOS/`](macOS/) — нативная оболочка и необходимые ресурсы MESH+ внутри приложения.
- [`linux/`](linux/) — пакеты Ubuntu/Debian и переносимые Linux-сборки.

Веб-клиент не публикуется как отдельный сайт; его файлы находятся только во
встроенных ресурсах приложений, где они нужны для автономной работы.

## Linux

На Ubuntu/Debian установи подходящий пакет:

```bash
sudo apt install ./mesh-plus_1.0.0_amd64.deb
```

Для ARM64 используй `_arm64.deb`. После установки запусти MESH+ из меню
приложений или командой `mesh-plus`. Для любого другого дистрибутива Linux
(Fedora, Arch, openSUSE, ALT Linux и других) подойдёт универсальный архив
`MESH-plus-Linux-x64-1.0.tar.gz` или `MESH-plus-Linux-arm64-1.0.tar.gz`:
распакуй его и запусти `./mesh-plus`, либо установи для текущего пользователя
командой `./install.sh`. Сервер доступен только на этом устройстве, а сессия
хранится в `~/.config/mesh-plus`.

### Сборка Linux-пакетов из исходников

На Linux/macOS нужны `curl`, `tar`, `npm`, `dpkg-deb` и `sha256sum`:

```bash
./linux/scripts/build-linux.sh
```

Скрипт скачивает официальный Node.js LTS, проверяет SHA-256 его архива и
собирает пакеты сразу для `x64` и `arm64`.

## Сборка macOS

Нужны Xcode Command Line Tools и Node.js 18+ (Node встраивается в `.app`):

```bash
./macOS/build-macos-app.sh
open "macOS/build/MESH+.app"
```

## Сборка Android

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
