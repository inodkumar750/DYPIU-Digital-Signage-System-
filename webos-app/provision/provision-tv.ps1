<#
  Sets up one rooted LG webOS TV for DYPIU OS: SSH key, Home Chooser, DYPIU OS.
  Run from a PowerShell window on a PC that is on the campus network:

      powershell -ExecutionPolicy Bypass -File webos-app\provision\provision-tv.ps1 -Ip 10.40.24.71

  Before running: the TV is rooted, Homebrew Channel is installed and its SSH server is ON.
  Needs: Node.js with the webOS CLI (`npm i -g @webos-tools/cli`) and OpenSSH (built into Windows 10/11).
#>
param(
  [Parameter(Mandatory = $true)][string]$Ip,
  [string]$Server = 'http://10.100.0.39:5000',
  [string]$KeyName = 'dypiu_tv1'
)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$sshDir = Join-Path $env:USERPROFILE '.ssh'
$key = Join-Path $sshDir $KeyName
$name = 'tv-' + ($Ip -replace '\.', '-')
$sshOpts = @('-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=NUL', '-o', 'ConnectTimeout=8')

function Step($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function Fail($t) { Write-Host "`nSTOPPED: $t" -ForegroundColor Red; exit 1 }

Step 'Checking tools'
if (-not (Get-Command ares-install -ErrorAction SilentlyContinue)) { Fail 'webOS CLI missing. Run: npm i -g @webos-tools/cli' }
if (-not (Test-Path $key) -or -not (Test-Path "$key.pub")) { Fail "SSH key $key not found. Copy dypiu_tv1 and dypiu_tv1.pub from the first PC (or the USB) into $sshDir" }
$homeIpk = Get-ChildItem $here -Filter 'org.webosbrew.homechooser*.ipk' | Select-Object -First 1
if (-not $homeIpk) { Fail "Home Chooser IPK not found in $here" }

Step "Checking the TV at $Ip (root SSH, port 22)"
& ssh @sshOpts -i $key -o BatchMode=yes "root@$Ip" 'echo ok' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Key not on this TV yet. Copying it now: type the Homebrew root password when asked (twice).' -ForegroundColor Yellow
  & scp @sshOpts "$key.pub" "root@${Ip}:/tmp/dypiu.pub"
  if ($LASTEXITCODE -ne 0) { Fail 'Cannot reach the TV on port 22. Is Homebrew Channel > Settings > SSH Server ON, and is the IP right?' }
  & ssh @sshOpts "root@$Ip" 'mkdir -p ~/.ssh && touch ~/.ssh/authorized_keys && grep -qF "$(cat /tmp/dypiu.pub)" ~/.ssh/authorized_keys || cat /tmp/dypiu.pub >> ~/.ssh/authorized_keys; chmod 700 ~/.ssh; chmod 600 ~/.ssh/authorized_keys; rm /tmp/dypiu.pub'
  & ssh @sshOpts -i $key -o BatchMode=yes "root@$Ip" 'echo ok' 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) { Fail 'Key copy did not work. Check the password and try again.' }
}
Write-Host 'SSH key login works.'

Step 'Registering the TV with the webOS CLI'
& ares-setup-device --add $name -i "host=$Ip" -i 'port=22' -i 'username=root' -i "privatekey=$KeyName" -i 'profile=tv' 2>$null | Out-Null
& ares-setup-device --modify $name -i "host=$Ip" -i 'port=22' -i 'username=root' -i "privatekey=$KeyName" -i 'profile=tv' 2>$null | Out-Null

Step 'Installing Home Chooser'
& ares-install -d $name $homeIpk.FullName
if ($LASTEXITCODE -ne 0) { Fail 'Home Chooser install failed.' }

Step 'Installing DYPIU OS (latest build from the campus server, local copy as backup)'
$tmp = Join-Path $env:TEMP 'NEXORA-TV.ipk'
try { Invoke-WebRequest -UseBasicParsing "$Server/NEXORA-TV.ipk" -OutFile $tmp -TimeoutSec 20 } catch { $tmp = $null }
if (-not $tmp -or (Get-Item $tmp).Length -lt 5000) { $tmp = Join-Path $here '..\..\public\NEXORA-TV.ipk'; Write-Host 'Server copy not available, using the local build.' -ForegroundColor Yellow }
$ipk = (Resolve-Path $tmp).Path
& ares-install -d $name $ipk
if ($LASTEXITCODE -ne 0) { Fail 'DYPIU OS install failed.' }

Step 'Checking'
$apps = & ares-install -d $name --list 2>$null
if (($apps -join ' ') -notmatch 'in\.ac\.dypiu\.nexora\.tv') { Fail 'DYPIU OS is not in the TV app list.' }
Write-Host 'Both apps are installed.' -ForegroundColor Green

Step 'Opening Home Chooser on the TV'
& ares-launch -d $name org.webosbrew.homechooser 2>$null | Out-Null

Write-Host @"

DONE for $Ip. Two things left, both on the TV:
  1. In Home Chooser pick  DYPIU OS  (one click), then press the Home button to check it.
  2. DYPIU OS shows a pairing code. Adopt it in the Control Center.
"@ -ForegroundColor Green
