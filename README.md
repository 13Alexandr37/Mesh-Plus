<div align="center">
  <img src="assets/mesh-plus-logo.svg" alt="MESH+" width="420">
  <p><strong>MESH+ — приложения для Android, macOS, Linux и Windows</strong></p>
  <p>Оценки, расписание и домашние задания из МЭШ — в спокойном интерфейсе.</p>
  <p>
    <a href="https://github.com/13Alexandr37/Mesh-Plus/releases">Скачать приложения</a> ·
    <a href="#windows">Windows</a> ·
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
| **MESH+ для Windows** | Windows 10 1809+ / 11, x64 | [Установщик](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Setup-2.0.0.exe) · [Portable ZIP](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Windows-x64-2.0.zip) |
| **MESH+ Modern** | Android 8+, ARM64 | [APK](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Android-Modern-2.0.apk) |
| **MESH+ Legacy** | Android 5+, ARM64/ARMv7 | [APK](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Android-Legacy-2.0.apk) |
| **MESH+ для macOS** | macOS 13+, Apple Silicon и Intel | [Универсальная сборка](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-macOS-universal-2.0.zip) |
| **MESH+ для Ubuntu / Debian (amd64)** | Ubuntu 20.04+, Debian 11+ | [DEB](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/mesh-plus_2.0.0_amd64.deb) |
| **MESH+ для Ubuntu / Debian (ARM64)** | ARM64 | [DEB](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/mesh-plus_2.0.0_arm64.deb) |
| **MESH+ для любых Linux x64** | Любой дистрибутив, x86_64 | [Универсальный TAR.GZ](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Linux-x64-2.0.tar.gz) |
| **MESH+ для любых Linux ARM64** | Любой дистрибутив, aarch64 | [Универсальный TAR.GZ](https://github.com/13Alexandr37/Mesh-Plus/releases/latest/download/MESH-plus-Linux-arm64-2.0.tar.gz) |

Все версии и контрольные суммы — во вкладке [Releases](https://github.com/13Alexandr37/Mesh-Plus/releases).

> **Важно о текущих сборках:** Android APK подписаны стандартным debug-ключом и предназначены для тестирования. macOS-приложение ad-hoc подписано, но не нотарифицировано Apple; при первом запуске используй контекстное меню **Открыть**. Windows-установщик не подписан сертификатом EV — SmartScreen может попросить подтвердить запуск (подробнее → «Выполнить в любом случае»). Требуется Microsoft Edge WebView2 Runtime (есть в Windows 11 и современном Windows 10).

## Возможности

- Оценки, средний балл, расписание и домашние задания из МЭШ.
- Главные экраны Expressive, Bento, «План на день» и «Спокойный обзор».
- ЦДЗ, контрольные, рейтинг класса, посещаемость и аналитика.
- Отдельный раздел «Москвёнок».
- OAuth/QR-вход; локальный сервер привязан только к `127.0.0.1`.
- **MESH+ 2.0.0:**
  - печать всего расписания или выбранной недели на A4 (книжная/альбомная ориентация) через системный диалог печати/PDF;
  - экспорт оценок: CSV-файл, печать/PDF и копирование таблицей;
  - напоминания о контрольных и проверочных в «Домашних заданиях» (блок «Скоро контрольные», метки у предметов, дедлайны ЦДЗ) и системные уведомления, пока приложение открыто или находится в трее;
  - решение ЦДЗ прямо в приложении: загрузка задания, ответы (один/несколько вариантов, текст, число, порядок, группы), сохранение в МЭШ, завершение и результат; для неподдерживаемых типов — быстрый переход в МЭШ;
  - «Вопросы для ИИ» и ссылки: предпросмотр вопросов с картинками, отдельные кнопки копирования, надёжный fallback буфера обмена;
  - Liquid Glass: размытие и преломление фона, режимы «Выключено / Мягкое / Полное», автоотключение при уменьшенной прозрачности и на слабых устройствах;
  - фоновое автопродление токенов МЭШ/ЦДЗ/Москвёнка с защитой от одновременных запросов и повтором после 401.
- Android работает автономно: Node.js запускается внутри приложения.
- macOS использует нативное окно WebKit, компактную панель и системный OAuth-возврат.
- Linux открывает локальное приложение в браузере; Node.js уже включён в пакет.
- Windows — нативная оболочка C#/.NET 8 + WebView2 с встроенным Node.js, треем, автозапуском, протоколом `dnevnik-mes://`, уведомлениями, буфером обмена и печатью.

## Исходный код

В репозитории исходники приложений для четырёх платформ:

- [`android/`](android/) — Android WebView-приложение и встроенный Node.js.
- [`macOS/`](macOS/) — нативная оболочка и необходимые ресурсы MESH+ внутри приложения.
- [`linux/`](linux/) — пакеты Ubuntu/Debian и переносимые Linux-сборки.
- [`windows/`](windows/) — оболочка C#/.NET 8 + WebView2, встроенный Node.js и Inno Setup установщик.

Веб-клиент не публикуется как отдельный сайт; его файлы находятся только во
встроенных ресурсах приложений, где они нужны для автономной работы.

## Windows

Скачай `MESH-plus-Setup-2.0.0.exe` (установщик) или `MESH-plus-Windows-x64-2.0.zip` (portable-версия: распакуй и запусти `MESH+.exe`). Установщик создаёт ярлыки, регистрирует протокол `dnevnik-mes://`, может включить автозапуск и предложит создать ярлык на рабочем столе. Данные и сессия хранятся в `%LOCALAPPDATA%\MESH+`.

Сборка из исходников на Windows (PowerShell 7+, .NET SDK 8, Node.js 22, Inno Setup 6):

```powershell
./windows/scripts/build-windows.ps1 -Version 2.0.0
```

Подробнее — в [`windows/README.md`](windows/README.md). Для GitHub Actions в репозитории лежит готовый workflow [`windows/ci/windows.yml`](windows/ci/windows.yml) — его можно скопировать в `.github/workflows/windows.yml`, если нужна автосборка на `windows-latest`.

## Linux

На Ubuntu/Debian установи подходящий пакет:

```bash
sudo apt install ./mesh-plus_2.0.0_amd64.deb
```

Для ARM64 используй `_arm64.deb`. После установки запусти MESH+ из меню
приложений или командой `mesh-plus`. Для любого другого дистрибутива Linux
(Fedora, Arch, openSUSE, ALT Linux и других) подойдёт универсальный архив
`MESH-plus-Linux-x64-2.0.tar.gz` или `MESH-plus-Linux-arm64-2.0.tar.gz`:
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
- Windows хранит сессию и настройки в `%LOCALAPPDATA%\MESH+`.
- Не вставляй токены и персональные данные в публичные Issues.

MESH+ — неофициальный проект сообщества; он не связан с mos.ru и не одобрен
Московской электронной школой. Доступность функций зависит от API МЭШ.

## Лицензия

Исходный код MESH+ распространяется по [MIT](LICENSE). Сторонние библиотеки,
Node.js и Android `libnode` сохраняют собственные лицензии.
