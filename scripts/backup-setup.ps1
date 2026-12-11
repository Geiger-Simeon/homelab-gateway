# sets up the automatic backup of the pi on this PC (ADR 0030): restic, an ssh key that can only
# start the backup, the encrypted restic repository on the backup disk and the scheduled task
# usage (from the repo): .\scripts\backup-setup.ps1 -PiHost 192.168.178.169 -Repository D:\homelab-backup
# afterwards: BACKUP_SSH_PUBKEY is in .env, deploy.ps1 (or setup-pi.sh) puts the key on the pi
# safe to run again; nothing gets installed on the backup disk, only the repository goes there
param(
    [Parameter(Mandatory = $true)][string]$PiHost,
    # folder on the backup disk, created if missing
    [Parameter(Mandatory = $true)][string]$Repository,
    # daily run; missed while the PC was off, it runs as soon as the PC is on again
    [string]$DailyAt = '20:00',
    [int]$KeepDaily = 7,
    [int]$KeepWeekly = 4,
    [int]$KeepMonthly = 12
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot

$ResticVersion = '0.20.0'
# from SHA256SUMS of the release
$ResticSha256 = 'bba9061c3dce081701ab353ec8cb73a78be73b71a538aad560f2d1067602b7fe'

$stateDir = Join-Path $env:LOCALAPPDATA 'homelab-backup'
$restic = Join-Path $stateDir 'restic.exe'
$passFile = Join-Path $stateDir 'restic-password'
$configFile = Join-Path $stateDir 'config.json'
$keyFile = Join-Path $env:USERPROFILE '.ssh\homelab-backup'

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }

# plain text of a SecureString, the unmanaged copy is wiped right away
function Plain([Security.SecureString]$Secure) {
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

# windows powershell turns stderr of native commands into errors, so not with 'Stop'
function Native {
    param([string]$Exe, [string[]]$Arguments)
    $old = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $out = & $Exe @Arguments 2>&1 | ForEach-Object { "$_" }
    $code = $LASTEXITCODE
    $ErrorActionPreference = $old
    return [pscustomobject]@{ Code = $code; Output = ($out -join "`n") }
}

New-Item -ItemType Directory -Force $stateDir | Out-Null

Step "restic $ResticVersion"
$have = if (Test-Path $restic) { (Native $restic @('version')).Output } else { '' }
if ($have -notmatch "restic $([regex]::Escape($ResticVersion)) ") {
    $name = "restic_${ResticVersion}_windows_amd64"
    $tmp = Join-Path $env:TEMP "homelab-backup-$PID"
    New-Item -ItemType Directory -Force $tmp | Out-Null
    try {
        $zip = Join-Path $tmp "$name.zip"
        # windows powershell 5.1 may still offer only TLS 1.0 by default, github needs 1.2;
        # without the progress bar the download in 5.1 is many times faster
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -UseBasicParsing -OutFile $zip "https://github.com/restic/restic/releases/download/v$ResticVersion/$name.zip"
        $sha = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower()
        if ($sha -ne $ResticSha256) { throw "checksum mismatch for $name.zip: $sha" }
        Expand-Archive -Force $zip $tmp
        Copy-Item -Force (Join-Path $tmp "$name.exe") $restic
    } finally { Remove-Item -Recurse -Force $tmp }
    Write-Host "installed $restic"
}
Write-Host (Native $restic @('version')).Output

Step 'ssh key for the backup'
if (-not (Test-Path $keyFile)) {
    New-Item -ItemType Directory -Force (Split-Path $keyFile) | Out-Null
    # no passphrase, the scheduled task runs without anyone at the keyboard; the pi only lets this
    # key start the backup stream. one argument string goes through unchanged, an empty "" for -N
    # would get lost or mangled in the argument passing of powershell 5.1 and 7
    $kg = Start-Process -FilePath 'ssh-keygen.exe' -NoNewWindow -Wait -PassThru `
        -ArgumentList "-q -t ed25519 -N `"`" -C homelab-backup -f `"$keyFile`""
    if ($kg.ExitCode -ne 0) { throw 'ssh-keygen failed' }
}
$pub = (Get-Content "$keyFile.pub" -Raw).Trim()
Write-Host $pub

Step 'BACKUP_SSH_PUBKEY in .env'
$envFile = Join-Path $repoRoot '.env'
if (Test-Path $envFile) {
    $lines = @(Get-Content $envFile)
    $line = "BACKUP_SSH_PUBKEY=`"$pub`""
    if ($lines -contains $line) {
        Write-Host 'already there'
    } else {
        if ($lines -match '^BACKUP_SSH_PUBKEY=') {
            $lines = $lines -replace '^BACKUP_SSH_PUBKEY=.*$', $line
        } else {
            $lines += $line
        }
        # utf8 without BOM, bash reads the file
        [IO.File]::WriteAllLines($envFile, [string[]]$lines, (New-Object Text.UTF8Encoding $false))
        Write-Host "written, deploy.ps1 puts the key on the pi"
    }
} else {
    Write-Host ".env missing, put this line in it: BACKUP_SSH_PUBKEY=`"$pub`""
}

Step 'restic password'
if (-not (Test-Path $passFile)) {
    Write-Host 'The password encrypts the repository. Without it the backup is lost, also for you:'
    Write-Host 'put it into the password manager as well, the copy here only works for this Windows account.'
    $p1 = Read-Host -AsSecureString 'New restic password'
    $p2 = Read-Host -AsSecureString 'Again'
    if ((Plain $p1) -cne (Plain $p2)) { throw 'passwords differ' }
    if ((Plain $p1).Length -lt 12) { throw 'at least 12 characters' }
    # DPAPI: only this Windows user on this PC can decrypt the file
    $p1 | ConvertFrom-SecureString | Set-Content -Encoding ASCII $passFile
    Write-Host "saved in $passFile (DPAPI)"
} else {
    Write-Host "already in $passFile"
}

Step 'config'
$config = [ordered]@{
    PiHost      = $PiHost
    Repository  = $Repository
    KeyFile     = $keyFile
    KeepDaily   = $KeepDaily
    KeepWeekly  = $KeepWeekly
    KeepMonthly = $KeepMonthly
}
$config | ConvertTo-Json | Set-Content -Encoding UTF8 $configFile
Get-Content $configFile | Write-Host

Step "restic repository in $Repository"
New-Item -ItemType Directory -Force $Repository | Out-Null
$env:RESTIC_REPOSITORY = $Repository
$secure = Get-Content $passFile | ConvertTo-SecureString
$env:RESTIC_PASSWORD = Plain $secure
try {
    if ((Native $restic @('cat', 'config')).Code -eq 0) {
        Write-Host 'exists, password fits'
    } elseif (Test-Path (Join-Path $Repository 'config')) {
        throw "$Repository is a restic repository, but the password doesn't fit"
    } else {
        $r = Native $restic @('init')
        Write-Host $r.Output
        if ($r.Code -ne 0) { throw 'restic init failed' }
    }
} finally {
    Remove-Item Env:RESTIC_PASSWORD, Env:RESTIC_REPOSITORY -ErrorAction SilentlyContinue
}

Step 'scheduled task \homelab\homelab-backup'
# the task runs a copy next to restic: a branch switch or a moved clone of the repo doesn't break it;
# running this script again updates the copy
$taskScript = Join-Path $stateDir 'backup-pi.ps1'
Copy-Item -Force (Join-Path $PSScriptRoot 'backup-pi.ps1') $taskScript
$me = "$env:USERDOMAIN\$env:USERNAME"
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$action = New-ScheduledTaskAction -Execute $ps -WorkingDirectory $stateDir -Argument (
    "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$taskScript`"")
$daily = New-ScheduledTaskTrigger -Daily -At $DailyAt
$logon = New-ScheduledTaskTrigger -AtLogOn -User $me
# give the network and the login a few minutes
$logon.Delay = 'PT10M'
# StartWhenAvailable: a run missed while the PC was off starts right after the next boot
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Hours 8)
# only while logged on: no stored Windows password, DPAPI and the toast work in the user session
$principal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskPath '\homelab\' -TaskName 'homelab-backup' -Force `
    -Action $action -Trigger @($daily, $logon) -Settings $settings -Principal $principal `
    -Description 'pulls the backup of the pi with restic (homelab-gateway, ADR 0030)' | Out-Null
Get-ScheduledTask -TaskPath '\homelab\' -TaskName 'homelab-backup' | Format-List TaskName, State

Write-Host "`nDone. Next: deploy.ps1 (puts the key on the pi), then a first run by hand:"
Write-Host "  .\scripts\backup-pi.ps1 -Force"
