# Print Android debug keystore SHA1 for Amap console binding
$keystore = Join-Path $env:USERPROFILE ".android\debug.keystore"
if (-not (Test-Path $keystore)) {
    Write-Error "Debug keystore not found: $keystore. Run an Android build first."
    exit 1
}
Write-Host "Keystore: $keystore"
Write-Host ""
keytool -list -v -keystore $keystore -alias androiddebugkey -storepass android -keypass android
