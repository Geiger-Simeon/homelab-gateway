# pulls the backup of the pi into the restic repository on the backup disk (ADR 0030)
# started by the scheduled task \homelab\homelab-backup (daily and at logon), set up by backup-setup.ps1;
# the task runs the copy in %LOCALAPPDATA%\homelab-backup that backup-setup.ps1 puts there
# usage (from the repo):
#   .\scripts\backup-pi.ps1                    backup, unless the last good one is younger than 20 hours
#   .\scripts\backup-pi.ps1 -Force             backup now
#   .\scripts\backup-pi.ps1 -List              snapshots in the repository
#   .\scripts\backup-pi.ps1 -Restore D:\restore [-Snapshot <id>]   writes homelab-pi.tar of a snapshot there
# log: %LOCALAPPDATA%\homelab-backup\backup.log, a failed run also shows a Windows notification
param(
    [switch]$Force,
    [switch]$List,
    [string]$Restore = '',
    [string]$Snapshot = 'latest',
    [int]$MinHours = 20
)
$ErrorActionPreference = 'Stop'

$stateDir = Join-Path $env:LOCALAPPDATA 'homelab-backup'
$restic = Join-Path $stateDir 'restic.exe'
$passFile = Join-Path $stateDir 'restic-password'
$configFile = Join-Path $stateDir 'config.json'
$logFile = Join-Path $stateDir 'backup.log'
$lastFile = Join-Path $stateDir 'last-success'
# fixed host name and tag in the snapshots, not the name of the PC
$snapHost = 'homelab-pi'
$tag = 'pi'

function Log($text) {
    $line = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $text
    Add-Content -Encoding UTF8 $logFile $line
    Write-Host $line
}

function Notify($title, $text) {
    # windows powershell 5.1 (the scheduled task) reaches the toast api directly, pwsh 7 doesn't
    try {
        $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
        $xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
        $nodes = $xml.GetElementsByTagName('text')
        $null = $nodes.Item(0).AppendChild($xml.CreateTextNode($title))
        $null = $nodes.Item(1).AppendChild($xml.CreateTextNode($text))
        $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
        [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show(
            [Windows.UI.Notifications.ToastNotification]::new($xml))
    } catch {
        Log "no notification possible: $($_.Exception.Message)"
    }
}

# runs restic, every output line goes into the log; stderr of native commands would be an error
# in windows powershell, so not with 'Stop'
function Restic([string[]]$Arguments) {
    Log "restic $($Arguments -join ' ')"
    $old = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & $restic @Arguments 2>&1 | ForEach-Object { Log "  $_" }
    $code = $LASTEXITCODE
    $ErrorActionPreference = $old
    if ($code -ne 0) { throw "restic $($Arguments[0]) failed (exit code $code)" }
}

# the log goes there, also for the errors below
New-Item -ItemType Directory -Force $stateDir | Out-Null
# keep the log small, one old file is enough
if ((Test-Path $logFile) -and (Get-Item $logFile).Length -gt 1MB) {
    Move-Item -Force $logFile "$logFile.old"
}

# everything that can fail is in the try, so every error gets into the log and the notification
try {
    foreach ($f in @($restic, $passFile, $configFile)) {
        if (-not (Test-Path $f)) { throw "$f missing, run .\scripts\backup-setup.ps1 first" }
    }
    $config = Get-Content -Raw $configFile | ConvertFrom-Json

    if (-not ($Force -or $List -or $Restore) -and (Test-Path $lastFile)) {
        $last = [datetime]::Parse((Get-Content $lastFile -Raw).Trim(), [Globalization.CultureInfo]::InvariantCulture)
        if ((Get-Date) - $last -lt (New-TimeSpan -Hours $MinHours)) {
            Log "last backup $($last.ToString('yyyy-MM-dd HH:mm')), younger than $MinHours hours, nothing to do"
            exit 0
        }
    }

    $env:RESTIC_REPOSITORY = $config.Repository
    # fails e.g. after an admin reset the Windows password, DPAPI can't decrypt the file then
    $secure = Get-Content $passFile | ConvertTo-SecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        $env:RESTIC_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }

    if (-not (Test-Path (Join-Path $config.Repository 'config'))) {
        throw "repository $($config.Repository) not reachable, is the backup disk there?"
    }
    if ($List) {
        Restic @('snapshots', '--host', $snapHost)
        exit 0
    }
    if ($Restore) {
        New-Item -ItemType Directory -Force $Restore | Out-Null
        Restic @('restore', $Snapshot, '--host', $snapHost, '--target', $Restore)
        Log "restored to $(Join-Path $Restore 'homelab-pi.tar')"
        exit 0
    }

    # the start time counts for the 20 hours: a run that ends late doesn't push the next day's run out
    $started = Get-Date
    Log "backup of $($config.PiHost) to $($config.Repository)"
    # the pi ignores the command, the key's forced command starts homelab-backup-stream;
    # restic stores no snapshot when ssh ends with an error
    Restic @('backup', '--host', $snapHost, '--tag', $tag,
        '--stdin-filename', 'homelab-pi.tar', '--stdin-from-command', '--',
        'ssh.exe', '-T', '-i', $config.KeyFile, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes',
        '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=30', '-o', 'StrictHostKeyChecking=accept-new',
        "homelab-backup@$($config.PiHost)")
    Restic @('forget', '--host', $snapHost, '--tag', $tag, '--prune',
        '--keep-daily', $config.KeepDaily, '--keep-weekly', $config.KeepWeekly, '--keep-monthly', $config.KeepMonthly)
    # structure of the repository plus a random 5 % of the data read back from the disk
    Restic @('check', '--read-data-subset', '5%')
    $started.ToString('o', [Globalization.CultureInfo]::InvariantCulture) | Set-Content -Encoding ASCII $lastFile
    Log 'backup done'
} catch {
    Log "ERROR: $($_.Exception.Message)"
    Notify 'homelab backup failed' "$($_.Exception.Message) - log: $logFile"
    exit 1
} finally {
    Remove-Item Env:RESTIC_PASSWORD, Env:RESTIC_REPOSITORY -ErrorAction SilentlyContinue
}
