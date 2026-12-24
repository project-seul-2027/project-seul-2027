param([string]$DevRoot = 'F:\Seul2027-Dev')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if (-not [IO.Path]::IsPathRooted($DevRoot) -or -not $DevRoot.StartsWith('F:\')) { throw 'Usare una cartella assoluta su F:.' }
foreach ($folder in @('downloads','jdk','sdk','gradle','android-user','temp','npm-cache','java-home')) { New-Item -ItemType Directory -Force -Path (Join-Path $DevRoot $folder) | Out-Null }
$downloadDir = Join-Path $DevRoot 'downloads'
$jdkRoot = Join-Path $DevRoot 'jdk'
if (-not (Get-ChildItem -LiteralPath $jdkRoot -Filter java.exe -Recurse -ErrorAction SilentlyContinue)) {
  Write-Output 'Scarico JDK 21 ufficiale Eclipse Temurin su F:...'
  $release = (Invoke-RestMethod 'https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse')[0]
  $archive = Join-Path $downloadDir 'temurin21.zip'
  Invoke-WebRequest -UseBasicParsing $release.binary.package.link -OutFile $archive
  if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $release.binary.package.checksum.ToLowerInvariant()) { throw 'Checksum JDK non valido.' }
  Expand-Archive -LiteralPath $archive -DestinationPath $jdkRoot -Force
}
$javaExe = Get-ChildItem -LiteralPath $jdkRoot -Filter java.exe -Recurse | Select-Object -First 1
$env:JAVA_HOME = Split-Path (Split-Path $javaExe.FullName)
$env:ANDROID_HOME = Join-Path $DevRoot 'sdk'
$env:ANDROID_USER_HOME = Join-Path $DevRoot 'android-user'
$env:GRADLE_USER_HOME = Join-Path $DevRoot 'gradle'
$env:TEMP = Join-Path $DevRoot 'temp'
$env:TMP = $env:TEMP
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
$manager = Join-Path $env:ANDROID_HOME 'cmdline-tools\latest\bin\sdkmanager.bat'
if (-not (Test-Path -LiteralPath $manager)) {
  Write-Output 'Scarico Android Command-line Tools ufficiali Google su F:...'
  [xml]$repo = (Invoke-WebRequest -UseBasicParsing 'https://dl.google.com/android/repository/repository2-3.xml').Content
  $package = $repo.SelectNodes("//*[local-name()='remotePackage']") | Where-Object { $_.path -eq 'cmdline-tools;latest' } | Select-Object -First 1
  $archiveNode = $package.archives.archive | Where-Object { $_.'host-os' -eq 'windows' } | Select-Object -First 1
  $archive = Join-Path $downloadDir 'android-commandline.zip'
  Invoke-WebRequest -UseBasicParsing ('https://dl.google.com/android/repository/' + $archiveNode.complete.url) -OutFile $archive
  if ((Get-FileHash -LiteralPath $archive -Algorithm SHA1).Hash.ToLowerInvariant() -ne ([string]$archiveNode.complete.checksum.'#text').ToLowerInvariant()) { throw 'Checksum Android tools non valido.' }
  $staging = Join-Path $downloadDir 'android-commandline'
  Expand-Archive -LiteralPath $archive -DestinationPath $staging -Force
  $source = [IO.Path]::GetFullPath((Join-Path $staging 'cmdline-tools'))
  $target = [IO.Path]::GetFullPath((Join-Path $env:ANDROID_HOME 'cmdline-tools\latest'))
  if (-not $source.StartsWith($DevRoot + '\') -or -not $target.StartsWith($DevRoot + '\')) { throw 'Percorsi di estrazione fuori dalla cartella autorizzata.' }
  New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
  Move-Item -LiteralPath $source -Destination $target
}
if ((Test-Path (Join-Path $env:ANDROID_HOME 'platforms\android-36\android.jar')) -and (Test-Path (Join-Path $env:ANDROID_HOME 'build-tools\36.0.0\aapt2.exe')) -and (Test-Path (Join-Path $env:ANDROID_HOME 'build-tools\35.0.0\aapt2.exe')) -and (Test-Path (Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe'))) { Write-Output 'SDK e JDK gia presenti su F:.'; exit 0 }
Write-Output 'Installo SDK 36 e build-tools su F: (licenze autorizzate dall utente)...'
$cli = Join-Path $env:ANDROID_HOME 'cmdline-tools\latest\bin\android.exe'
& $cli --no-metrics --sdk "$env:ANDROID_HOME" sdk install 'platform-tools' 'platforms/android-36' 'build-tools/36.0.0' 'build-tools/35.0.0'
if ($LASTEXITCODE -ne 0) { throw "Installazione SDK: exit $LASTEXITCODE" }
foreach ($component in @('platforms\android-36\android.jar','build-tools\36.0.0\aapt2.exe','build-tools\35.0.0\aapt2.exe','platform-tools\adb.exe')) {
  if (-not (Test-Path -LiteralPath (Join-Path $env:ANDROID_HOME $component))) { throw "Componente mancante: $component" }
}
Write-Output 'Toolchain Android pronta su F:.'
