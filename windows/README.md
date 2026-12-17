# MESH+ для Windows

Нативная оболочка на C# / .NET 8 + Microsoft Edge WebView2. Внутри — тот же веб-клиент и Node.js-сервер, что в macOS, Linux и Android сборках. Сервер слушает только `127.0.0.1` на свободном порту.

## Что умеет оболочка

- Запускает встроенный Node.js (`server\runtime\node.exe`) с данными в `%LOCALAPPDATA%\MESH+\data` (сессия МЭШ сохраняется между запусками).
- Окно с WebView2; при закрытии сворачивается в системный трей и продолжает присылать напоминания о контрольных.
- Один экземпляр приложения: повторный запуск активирует уже открытое окно.
- Протокол `dnevnik-mes://` для OAuth-возврата из mos.ru (регистрируется в `HKCU\Software\Classes\dnevnik-mes` при запуске и установщиком).
- Автозапуск при входе в Windows (галочка в меню трея и в установщике).
- Системные уведомления (трей/центр уведомлений), нативный буфер обмена, печать через системный диалог.
- Скачивание CSV с оценками через стандартную загрузку WebView2.

## Сборка

Локально на Windows (PowerShell 7+):

```powershell
# один раз:
choco install innosetup dotnet-sdk-8.0 nodejs -y

./windows/scripts/build-windows.ps1 -Version 2.0.0
```

Скрипт:

1. Копирует веб-ядро из `macOS/Resources/Server` в `dist/win-x64/server` и ставит production-зависимости (`npm ci --omit=dev`).
2. Скачивает `node.exe` v22.24.0 (win-x64) с проверкой SHA256.
3. Публикует self-contained `MESH+.exe` (`dotnet publish -r win-x64`).
4. Собирает `dist/MESH-plus-Windows-x64-2.0.zip` (portable).
5. Собирает установщик `dist/installer/MESH-plus-Setup-2.0.0.exe` через Inno Setup (`windows/installer/MeshPlus.iss`).

Готовый GitHub Actions workflow лежит в `windows/ci/windows.yml`: он запускается на `windows-latest` по тегу `v*`, вручную (`workflow_dispatch`) или при изменениях в `windows/`, и прикладывает `.exe` установщик и portable `.zip` к релизу. Чтобы включить автосборку, скопируй его в `.github/workflows/windows.yml`.

## Требования на компьютере

- Windows 10 1809+ или Windows 11, x64.
- Microsoft Edge WebView2 Runtime (входит в Windows 11 и современный Windows 10; если нет — установщик предложит скачать).

## Структура

```
windows/
  MeshPlus.Windows/        C# WinForms + WebView2
    Program.cs             точка входа, single-instance
    MainForm.cs            окно, трей, WebView2, мосты, печать, deep links
    MeshServer.cs          запуск встроенного Node.js на loopback
    SingleInstance.cs      named pipe для повторного запуска
    Assets/                иконка
  installer/MeshPlus.iss   Inno Setup
  scripts/build-windows.ps1
```
