param([switch]$Software)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\native-env.ps1"
$avdName='Seul2027_API36'
$avdDir=Join-Path $env:ANDROID_AVD_HOME "$avdName.avd"
New-Item -ItemType Directory -Force $avdDir | Out-Null
$config=@"
AvdId=$avdName
abi.type=x86_64
avd.ini.displayname=Seul 2027 API 36
PlayStore.enabled=false
disk.dataPartition.size=2G
fastboot.forceColdBoot=yes
hw.cpu.arch=x86_64
hw.cpu.ncore=2
hw.gps=yes
hw.gpu.enabled=yes
hw.gpu.mode=swiftshader
hw.keyboard=yes
hw.lcd.density=320
hw.lcd.height=1600
hw.lcd.width=720
hw.ramSize=2048
image.sysdir.1=system-images/android-36/google_apis/x86_64/
tag.id=google_apis
tag.display=Google APIs
vm.heapSize=256
"@
Set-Content -LiteralPath (Join-Path $avdDir 'config.ini') -Value $config -Encoding ascii
Set-Content -LiteralPath (Join-Path $env:ANDROID_AVD_HOME "$avdName.ini") -Value "avd.ini.encoding=UTF-8`npath=$avdDir`ntarget=android-36" -Encoding ascii
$logDir='F:\Seul2027-Dev\qa'
New-Item -ItemType Directory -Force $logDir | Out-Null
$emulator=Join-Path $env:ANDROID_HOME 'emulator\emulator.exe'
$args=@('-avd',$avdName,'-port','5554','-no-snapshot','-no-boot-anim','-no-audio','-no-window','-gpu','swiftshader')
if($Software){$env:ANDROID_I_WANT_MY_TCG='yes'; $args+=@('-accel','off')}
$process=Start-Process -FilePath $emulator -ArgumentList $args -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDir 'emulator-stdout.txt') -RedirectStandardError (Join-Path $logDir 'emulator-stderr.txt')
Write-Output "Emulator PID: $($process.Id). Log: $logDir"

