<#
.SYNOPSIS
  Registers (or removes) a Task Scheduler task that runs `orca plugin update --all --json`
  hourly and at logon, for the current user, only while that user is logged on.
.DESCRIPTION
  "Only while logged on" keeps the user's Git Credential Manager / gh credentials available,
  which a private plugin repository needs. The task runs hidden and logs to
  %LOCALAPPDATA%\orca-plugin-update\update.log; exit 3 (approval needed) raises a toast.
  No administrator rights needed.
.EXAMPLE
  .\register-update-task.ps1              # register (or re-register) the task
  .\register-update-task.ps1 -DryRun      # check Orca and list installed plugins, change nothing
  .\register-update-task.ps1 -RunNow      # start the registered task once and show the log tail
  .\register-update-task.ps1 -Unregister  # remove the task and its copied script
#>
param(
    [switch]$Unregister,
    [switch]$DryRun,
    [switch]$RunNow,
    [string]$OrcaCli = '',
    [string]$TaskName = 'Orca plugin update'
)

$ErrorActionPreference = 'Stop'
$InstallDir = Join-Path $env:LOCALAPPDATA 'orca-plugin-update'
$Runner = Join-Path $InstallDir 'update-plugins.ps1'
$LogFile = Join-Path $InstallDir 'update.log'
$Source = Join-Path $PSScriptRoot 'update-plugins.ps1'

function Resolve-Cli {
    # Prefer the stable `orca` on PATH over ORCA_CLI_COMMAND, which can point at a per-run shim.
    if ($OrcaCli) { return $OrcaCli }
    $cmd = Get-Command orca -CommandType Application, ExternalScript -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    if ($env:ORCA_CLI_COMMAND) { return $env:ORCA_CLI_COMMAND }
    return ''
}

function Register-UpdateTask([string]$Cli) {
    New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
    Copy-Item -LiteralPath $Source -Destination $Runner -Force
    $psArgs = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Runner`""
    if ($Cli) { $psArgs += " -OrcaCli `"$Cli`"" }
    $powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    # conhost --headless (Windows 11) starts the console without a window; elsewhere a hidden
    # PowerShell window can flash briefly.
    if ([Environment]::OSVersion.Version.Build -ge 22000) {
        $action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$powershell`" $psArgs"
    } else {
        $action = New-ScheduledTaskAction -Execute $powershell -Argument $psArgs
    }
    $user = "$env:USERDOMAIN\$env:USERNAME"
    $hourly = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 1)
    $logon = New-ScheduledTaskTrigger -AtLogOn -User $user
    $logon.Delay = 'PT2M'  # give Orca time to start
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($hourly, $logon) -Principal $principal `
        -Settings $settings -Description 'orca plugin update --all (TRAM Kit tools/updates/windows)' -Force | Out-Null
    Write-Host "registered '$TaskName' for $user (hourly and at logon, only while logged on)"
    Write-Host "Orca CLI: $(if ($Cli) { $Cli } else { 'resolved at run time (ORCA_CLI_COMMAND or orca on PATH)' })"
    Write-Host "log: $LogFile"
}

if ($Unregister) {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "removed '$TaskName'"
    } else { Write-Host "'$TaskName' is not registered" }
    Remove-Item -LiteralPath $Runner -Force -ErrorAction SilentlyContinue
    exit 0
}

$cli = Resolve-Cli
if ($DryRun) {
    $runArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $Source, '-DryRun')
    if ($cli) { $runArgs += @('-OrcaCli', $cli) }
    & (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') @runArgs
    exit $LASTEXITCODE
}
if ($RunNow) {
    Start-ScheduledTask -TaskName $TaskName
    Start-Sleep -Seconds 2
    while ((Get-ScheduledTask -TaskName $TaskName).State -eq 'Running') { Start-Sleep -Seconds 2 }
    $info = Get-ScheduledTaskInfo -TaskName $TaskName
    Write-Host "last result: $($info.LastTaskResult) (0 ok, 3 approval needed, 1 failed)"
    if (Test-Path -LiteralPath $LogFile) { Get-Content -LiteralPath $LogFile -Tail 10 }
    exit 0
}
Register-UpdateTask $cli
