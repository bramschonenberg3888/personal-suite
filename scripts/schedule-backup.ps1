# Registers a daily Windows scheduled task that runs scripts/backup-db.mjs.
# -Hosted registers a second task that backs up the hosted database (HOSTED_DATABASE_URL in .env).
# Re-running replaces the task. Remove it with: Unregister-ScheduledTask <task name> -Confirm:$false
param([string]$At = '13:00', [switch]$Hosted)

$taskName = if ($Hosted) { 'personal-suite-db-backup-hosted' } else { 'personal-suite-db-backup' }
$scriptArgs = if ($Hosted) { '--env-file-if-exists=.env scripts/backup-db.mjs --hosted' } else { '--env-file-if-exists=.env scripts/backup-db.mjs' }

$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction Stop).Source
$action = New-ScheduledTaskAction -Execute $node `
  -Argument $scriptArgs -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At $At
# StartWhenAvailable runs a missed backup as soon as the PC is on again
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
  -Settings $settings -Description 'Daily pg_dump of personal_suite with restore check' -Force | Out-Null
Write-Host "Scheduled $taskName daily at $At (node: $node)"
