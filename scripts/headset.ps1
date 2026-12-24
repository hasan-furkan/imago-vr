# One command before putting the headset on: checks the cable, connects the port, starts the server, opens the page in the headset.
#   powershell -NoProfile -File .\scripts\headset.ps1          start
#   powershell -NoProfile -File .\scripts\headset.ps1 -Stop    stop the server that this script started
#   powershell -NoProfile -File .\scripts\headset.ps1 -Log     start, and write the development log to reports\device-log.jsonl
param([switch]$Stop, [switch]$Log)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pidFile = Join-Path $root 'reports\dev-server.pid'
$serverLog = Join-Path $root 'reports\dev-server.log'
$url = 'http://localhost:5410'

function Test-Page {
  try { return (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri 'http://127.0.0.1:5410').Content -match 'Imago' } catch { return $false }
}
function Test-Port {
  $client = New-Object Net.Sockets.TcpClient
  try { $client.Connect('127.0.0.1', 5410); return $true } catch { return $false } finally { $client.Dispose() }
}

if ($Stop) {
  if (Test-Path $pidFile) {
    $id = [int](Get-Content $pidFile)
    $server = Get-CimInstance Win32_Process -Filter "ProcessId = $id"
    # Process numbers are used again by Windows: only stop it if it really is this server.
    if ($server -and $server.CommandLine -match 'vite' -and $server.CommandLine -match '5410') {
      Stop-Process -Id $id -Force
      'Server stopped.'
    } else { 'The server was not running.' }
    Remove-Item $pidFile
  } else { 'No server was started by this script.' }
  exit 0
}

if (-not (Get-Command adb -ErrorAction SilentlyContinue)) { 'adb was not found. It comes with "Android platform-tools".'; exit 1 }
# adb writes to stderr when it starts its own server; that is not an error.
$ErrorActionPreference = 'Continue'
$devices = @(& adb devices 2>$null | Select-Object -Skip 1 | Where-Object { $_ -match '\S+\s+\S+' -and $_ -notmatch '^\*' } | ForEach-Object { $name, $state = $_ -split '\s+', 2; [pscustomobject]@{ Name = $name; State = $state.Trim() } })
$ErrorActionPreference = 'Stop'

$ready = @($devices | Where-Object State -eq 'device')
if ($ready.Count -eq 0) {
  if ($devices | Where-Object State -eq 'unauthorized') {
    'The headset is connected but does not trust this computer yet. Put it on, allow USB debugging, then run this again.'
  } elseif ($devices.Count -gt 0) {
    "The headset is connected but not ready ($($devices[0].State)). Pull the cable, put it back, then run this again."
  } else {
    'No headset found. Connect it with the USB cable, switch it on, then run this again.'
  }
  exit 1
}
if ($ready.Count -gt 1) {
  # An emulator or a phone may be connected too: prefer the Quest.
  $quest = @($ready | Where-Object { (& adb -s $_.Name shell getprop ro.product.manufacturer) -match 'Oculus|Meta' })
  if ($quest.Count -ne 1) { 'More than one device is connected. Leave only the headset, then run this again.'; exit 1 }
  $ready = $quest
}
$device = $ready[0].Name

& adb -s $device reverse tcp:5410 tcp:5410 | Out-Null
if ($LASTEXITCODE -ne 0) { 'The port could not be connected (adb reverse).'; exit 1 }

if ($Log -and (Test-Page)) { 'A server is already running: -Log only counts for a new one. Stop it first (-Stop).'; exit 1 }
if (-not (Test-Page)) {
  if (Test-Port) { 'Port 5410 is used by another program. Close it, then run this again.'; exit 1 }
  $vite = Join-Path $root 'node_modules\vite\bin\vite.js'
  if (-not (Test-Path $vite)) { 'Packages are missing. Run "npm install" in this folder first.'; exit 1 }
  New-Item -ItemType Directory -Force (Join-Path $root 'reports') | Out-Null
  $env:IMAGO_LOG = if ($Log) { 'reports/device-log.jsonl' } else { $null }
  $server = Start-Process -FilePath (Get-Command node).Source -ArgumentList "`"$vite`"", '--host', '127.0.0.1', '--port', '5410', '--strictPort' `
    -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput $serverLog -RedirectStandardError "$serverLog.err"
  Set-Content -Path $pidFile -Value $server.Id -Encoding ascii
  $tries = 0
  while (-not (Test-Page)) {
    if (++$tries -gt 40 -or $server.HasExited) { "The server did not start. See $serverLog.err"; exit 1 }
    Start-Sleep -Milliseconds 500
  }
}

& adb -s $device shell am start -a android.intent.action.VIEW -d $url com.oculus.browser | Out-Null
if ($LASTEXITCODE -ne 0) { "The page could not be opened by itself. Open $url in the headset's browser."; exit 1 }
"Ready. The page is open in the headset's browser ($url). Put the headset on."
