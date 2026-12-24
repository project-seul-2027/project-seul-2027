param([string]$DevRoot = 'F:\Seul2027-Dev')
$ErrorActionPreference = 'Stop'
$jdk = Get-ChildItem -LiteralPath (Join-Path $DevRoot 'jdk') -Filter java.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $jdk) { throw 'JDK non trovato su F:. Esegui prima scripts/setup-android-f.ps1.' }
$env:JAVA_HOME = Split-Path (Split-Path $jdk.FullName)
$env:ANDROID_HOME = Join-Path $DevRoot 'sdk'
$env:ANDROID_USER_HOME = Join-Path $DevRoot 'android-user'
$env:ANDROID_AVD_HOME = Join-Path $DevRoot 'avd'
$env:GRADLE_USER_HOME = Join-Path $DevRoot 'gradle'
$env:npm_config_cache = Join-Path $DevRoot 'npm-cache'
$env:TEMP = Join-Path $DevRoot 'temp'
$env:TMP = $env:TEMP
$javaHomeForOptions = (Join-Path $DevRoot 'java-home').Replace('\','/')
$tempForOptions = $env:TEMP.Replace('\','/')
$env:GRADLE_OPTS = "-Djava.io.tmpdir=$tempForOptions -Duser.home=$javaHomeForOptions"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:PATH"
$repoRoot = Split-Path $PSScriptRoot
$sdkForProperties = $env:ANDROID_HOME.Replace('\','/')
Set-Content -LiteralPath (Join-Path $repoRoot 'android\local.properties') -Encoding ascii -Value "sdk.dir=$sdkForProperties"
