param(
    [string]$Version = "2.0.0",
    [string]$NodeVersion = "v22.24.0",
    [string]$Configuration = "Release",
    [switch]$SkipInstaller
)

$ErrorActionPreference = "Stop"

$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$serverSrc = Join-Path $root "macOS\Resources\Server"
$project = Join-Path $root "windows\MeshPlus.Windows\MeshPlus.Windows.csproj"
$distRoot = Join-Path $root "dist"
$publishDir = Join-Path $distRoot "win-x64"
$installerDir = Join-Path $distRoot "installer"
$portableName = "MESH-plus-Windows-x64-$($Version -replace '\.\d+$', '')"
$portableZip = Join-Path $distRoot "$portableName.zip"

Write-Host "==> MESH+ Windows build $Version"

if (Test-Path $publishDir) { Remove-Item -Recurse -Force $publishDir }
New-Item -ItemType Directory -Force -Path $publishDir | Out-Null
New-Item -ItemType Directory -Force -Path $installerDir | Out-Null

# 1. Embedded web core (same files as the desktop apps).
$serverDst = Join-Path $publishDir "server"
New-Item -ItemType Directory -Force -Path $serverDst | Out-Null
foreach ($file in @("server.js", "app.js", "styles.css", "index.html", "package.json", "package-lock.json")) {
    Copy-Item (Join-Path $serverSrc $file) (Join-Path $serverDst $file) -Force
}
$caFile = Join-Path $root "android\app\src\main\assets\nodejs-project\cacert.pem"
if (Test-Path $caFile) { Copy-Item $caFile (Join-Path $serverDst "cacert.pem") -Force }

Write-Host "==> Installing server dependencies (production only)"
Push-Location $serverDst
try {
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
} finally {
    Pop-Location
}

# 2. Bundled Node.js runtime for Windows x64.
Write-Host "==> Downloading Node.js $NodeVersion (win-x64)"
$runtimeDir = Join-Path $serverDst "runtime"
New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null
$nodeExe = Join-Path $runtimeDir "node.exe"
$baseUrl = "https://nodejs.org/dist/$NodeVersion"
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("meshplus-node-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
    Invoke-WebRequest -Uri "$baseUrl/win-x64/node.exe" -OutFile $nodeExe -UseBasicParsing
    Invoke-WebRequest -Uri "$baseUrl/SHASUMS256.txt" -OutFile (Join-Path $tmp "SHASUMS256.txt") -UseBasicParsing
    $sums = Get-Content (Join-Path $tmp "SHASUMS256.txt")
    $expected = ($sums | Where-Object { $_ -match "win-x64/node\.exe$" } | Select-Object -First 1)
    if (-not $expected) { throw "Could not find win-x64/node.exe checksum" }
    $expectedHash = ($expected -split "\s+")[0].ToLowerInvariant()
    $actualHash = (Get-FileHash -Algorithm SHA256 $nodeExe).Hash.ToLowerInvariant()
    if ($expectedHash -ne $actualHash) {
        throw "node.exe checksum mismatch: expected $expectedHash, got $actualHash"
    }
    Write-Host "    node.exe SHA256 OK: $actualHash"
} finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}

# 3. Publish the WinForms + WebView2 host (self-contained, win-x64).
Write-Host "==> Publishing .NET host"
dotnet publish $project -c $Configuration -r win-x64 --self-contained true `
    -p:EnableWindowsTargeting=true -p:DebugType=None -p:DebugSymbols=false -o $publishDir
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed" }

$exePath = Join-Path $publishDir "MESH+.exe"
if (-not (Test-Path $exePath)) { throw "Published executable not found: $exePath" }

# 4. Portable zip.
if (Test-Path $portableZip) { Remove-Item -Force $portableZip }
Write-Host "==> Packing portable zip"
Compress-Archive -Path (Join-Path $publishDir "*") -DestinationPath $portableZip -CompressionLevel Optimal
Write-Host "    $portableZip"

# 5. Inno Setup installer.
if (-not $SkipInstaller) {
    $iscc = $null
    $candidates = @(
        (Get-Command "ISCC.exe" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
        "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
        "${env:ProgramFiles}\Inno Setup 6\ISCC.exe"
    ) | Where-Object { $_ -and (Test-Path $_) }
    if ($candidates) { $iscc = $candidates | Select-Object -First 1 }
    if ($iscc) {
        Write-Host "==> Building installer with Inno Setup"
        $iss = Join-Path $root "windows\installer\MeshPlus.iss"
        & $iscc "/DAppVersion=$Version" "/DSourceDir=$publishDir" "/DOutputDir=$installerDir" $iss
        if ($LASTEXITCODE -ne 0) { throw "ISCC failed" }
    } else {
        Write-Warning "Inno Setup (ISCC.exe) not found — installer skipped. Install it with: choco install innosetup -y"
    }
}

Write-Host ""
Write-Host "Build complete:"
Get-ChildItem $distRoot -Filter "*Windows*" | ForEach-Object { Write-Host "  $($_.FullName)" }
if (Test-Path $installerDir) {
    Get-ChildItem $installerDir -Filter "*.exe" | ForEach-Object { Write-Host "  $($_.FullName)" }
}
