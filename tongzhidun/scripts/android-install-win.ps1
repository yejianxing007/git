# Windows：在含中文路径下安装 Android Debug 包（绕过 ninja/Kotlin 路径问题）
param(
    [ValidateSet('parent', 'child')]
    [string]$App = 'parent'
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$parentDir = Split-Path $projectRoot -Parent
$linkPath = Join-Path $parentDir 'tongzhidun'

if (-not (Test-Path $linkPath)) {
    Write-Host "[android-install-win] Creating junction: $linkPath -> $projectRoot"
    cmd /c "mklink /J `"$linkPath`" `"$projectRoot`""
}

$androidDir = Join-Path $linkPath "packages\$App-app\android"
if (-not (Test-Path (Join-Path $androidDir 'gradlew.bat'))) {
    throw "Android project not found: $androidDir"
}

$port = if ($App -eq 'child') { 8082 } else { 8081 }
Write-Host "[android-install-win] Installing $App-app (Metro port $port) via $linkPath"

Push-Location $androidDir
try {
    & .\gradlew.bat app:installDebug "-PreactNativeDevServerPort=$port"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}

Write-Host "[android-install-win] Done. Start Metro: npm run ${App}:start"
