# Registers a daily Windows scheduled task that runs scripts/backup-db.mjs.
# Re-running replaces the task. Remove it with: Unregister-ScheduledTask personal-suite-db-backup -Confirm:$false
param([string]$At = '13:00')

$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction Stop).Source
$action = New-ScheduledTaskAction -Execute $node `
  -Argument '--env-file-if-exists=.env scripts/backup-db.mjs' -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At $At
# StartWhenAvailable runs a missed backup as soon as the PC is on again
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)

Register-ScheduledTask -TaskName 'personal-suite-db-backup' -Action $action -Trigger $trigger `
  -Settings $settings -Description 'Daily pg_dump of personal_suite with restore check' -Force | Out-Null
Write-Host "Scheduled personal-suite-db-backup daily at $At (node: $node)"
