<#
.SYNOPSIS
  Runs `orca plugin update --all --json` for the scheduled task and appends to a small log.
.DESCRIPTION
  Quiet when Orca is not running (the CLI needs the running app). Exit 3 (an update needs approval)
  and real failures (for example git_auth_failed) raise a toast and a log line. After every run it
  reads `plugin list --json`: an installed plugin with status error (an Orca update broke its
  manifest, `requires Orca ...`) or needsReconsent (stopped until approved again) is logged each
  time and toasted once, until the set of problems changes (state: problems.txt beside the log).
  Log: %LOCALAPPDATA%\orca-plugin-update\update.log (last 500 lines kept).
.PARAMETER OrcaCli
  Path of the Orca CLI. Default: $env:ORCA_CLI_COMMAND, else `orca` on PATH.
.PARAMETER DryRun
  Check Orca and list the installed (not bundled, not dev) plugins; change nothing.
#>
param([string]$OrcaCli = '', [switch]$DryRun)

$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$LogDir = Join-Path $env:LOCALAPPDATA 'orca-plugin-update'
$LogFile = Join-Path $LogDir 'update.log'

function Write-Log([string]$Text) {
    New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
    $line = '{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $Text
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    Write-Host $line
    $all = @(Get-Content -Path $LogFile -Encoding UTF8)
    if ($all.Count -gt 600) { $all[-500..-1] | Set-Content -Path $LogFile -Encoding UTF8 }
}

function Show-Toast([string]$Title, [string]$Body) {
    try {
        $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
        $xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
        $texts = $xml.GetElementsByTagName('text')
        $null = $texts.Item(0).AppendChild($xml.CreateTextNode($Title))
        $null = $texts.Item(1).AppendChild($xml.CreateTextNode($Body))
        $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
        [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
    } catch {
        Write-Log "toast unavailable ($($_.Exception.Message)); see this log"
    }
}

function Resolve-OrcaCli {
    foreach ($candidate in @($OrcaCli, $env:ORCA_CLI_COMMAND)) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
    }
    $cmd = Get-Command orca -CommandType Application, ExternalScript -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    return $null
}

function Get-Keys($List, [switch]$WithCode) {
    $items = @($List | Where-Object { $_ })
    if (-not $items.Count) { return 'none' }
    ($items | ForEach-Object {
        $key = if ($_.pluginKey) { $_.pluginKey } else { "$_" }
        if ($WithCode) { "$key $($_.code)" } else { $key }
    }) -join ', '
}

function Get-Summary($Json) {
    $data = if ($Json.result) { $Json.result } elseif ($Json.error.data) { $Json.error.data } else { $null }
    if (-not $data) { return "error: $($Json.error.code) $($Json.error.message)" }
    "updated: $(Get-Keys $data.updates); approval: $(Get-Keys $data.approvals); failed: $(Get-Keys $data.failed -WithCode)"
}

function Get-PluginProblems([string]$Cli) {
    # Installed (not bundled) plugins Orca will not run, as "key: reason"; $null when unreadable.
    try { $list = (& $Cli plugin list --json 2>$null | Out-String) | ConvertFrom-Json } catch { return $null }
    if (-not $list.result) { return $null }
    $items = @($list.result.plugins | Where-Object { -not $_.bundled -and ($_.status -eq 'error' -or $_.needsReconsent) } |
        ForEach-Object {
            if ($_.status -eq 'error') {
                $why = if ($_.error.message) { $_.error.message } elseif ($_.error) { "$($_.error)" } else { 'unknown' }
                "$($_.pluginKey): error: $why"
            } else { "$($_.pluginKey): needs approval again (needsReconsent)" }
        })
    return , $items  # the comma keeps an empty array from unrolling to $null
}

function Test-Plugins([string]$Cli) {
    # Logs every problem on each run; toasts only when the set differs from the last toasted one.
    $problems = Get-PluginProblems $Cli
    if ($null -eq $problems) { Write-Log 'plugin list unreadable; plugin status not checked'; return }
    $stateFile = Join-Path $LogDir 'problems.txt'
    if (-not $problems.Count) {
        Write-Log 'plugin status ok'
        if (Test-Path -LiteralPath $stateFile) { Set-Content -Path $stateFile -Value '' -Encoding UTF8 }
        return
    }
    $problems | ForEach-Object { Write-Log "PLUGIN NOT RUNNING: $_" }
    $text = $problems -join "`n"
    $last = if (Test-Path -LiteralPath $stateFile) { (Get-Content -Raw -Path $stateFile -Encoding UTF8).Trim() } else { '' }
    if ($last -eq $text) { return }
    Set-Content -Path $stateFile -Value $text -Encoding UTF8
    Show-Toast 'Orca plugin not running' "$text`nSee: orca plugin list; orca plugin logs <plugin>."
}

function Invoke-Update([string]$Cli) {
    $raw = (& $Cli plugin update --all --json 2>&1 | Out-String).Trim()
    $code = $LASTEXITCODE
    $json = $null
    try { $json = $raw | ConvertFrom-Json } catch { }
    $summary = if ($json) { Get-Summary $json } else { $raw }
    if ($code -eq 0) { Write-Log "ok; $summary"; return 0 }
    if ($raw -match 'runtime_unavailable') { Write-Log 'Orca is not running; skipped'; return 0 }
    if ($code -eq 3) {
        Write-Log "APPROVAL NEEDED (exit 3); $summary"
        Write-Log $raw
        Show-Toast 'Orca plugin update needs approval' 'An update asks for new access and was not installed. Run: orca plugin update --all (it prints the --approve command).'
        return 3
    }
    Write-Log "FAILED (exit $code); $summary"
    Write-Log $raw
    Show-Toast 'Orca plugin update failed' $summary
    return $code
}

$cli = Resolve-OrcaCli
if (-not $cli) { Write-Log 'no Orca CLI found (pass -OrcaCli or put orca on PATH); skipped'; exit 0 }
$status = $null
try { $status = (& $cli status --json 2>$null | Out-String) | ConvertFrom-Json } catch { }
if (-not $status -or -not $status.result.runtime.reachable) { Write-Log 'Orca is not running; skipped'; exit 0 }
if ($DryRun) {
    Write-Log "dry run: Orca is running; would run: $cli plugin update --all --json"
    try {
        $list = (& $cli plugin list --json 2>$null | Out-String) | ConvertFrom-Json
        $list.result.plugins | Where-Object { -not $_.isDev -and -not $_.bundled } |
            ForEach-Object { Write-Log "installed: $($_.pluginKey) $($_.version) from $($_.source.reference)" }
    } catch { Write-Log "plugin list failed: $($_.Exception.Message)" }
    Test-Plugins $cli
    exit 0
}
$code = Invoke-Update $cli
Test-Plugins $cli
exit $code
