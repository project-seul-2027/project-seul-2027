param([ValidateSet('assembleDebug','signingReport','devices','open')][string]$Task = 'assembleDebug')
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\native-env.ps1"
$repoRoot = Split-Path $PSScriptRoot
if ($Task -eq 'devices') { & "$env:ANDROID_HOME\platform-tools\adb.exe" devices; exit $LASTEXITCODE }
if ($Task -eq 'open') { Push-Location $repoRoot; try { & npx.cmd cap open android; exit $LASTEXITCODE } finally { Pop-Location } }
Push-Location (Join-Path $repoRoot 'android')
try {
  & '.\gradlew.bat' ":app:$Task" --no-daemon --console=plain
  exit $LASTEXITCODE
} finally { Pop-Location }
