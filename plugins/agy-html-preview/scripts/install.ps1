param(
  [Parameter(Position = 0)]
  [ValidateSet('install', 'uninstall', 'validate', 'status')]
  [string]$Command = 'install',

  [string]$Target
)

$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ArgsList = @((Join-Path $ScriptDir 'install.mjs'), $Command)
if ($Target) {
  $ArgsList += @('--target', $Target)
}

& node @ArgsList
exit $LASTEXITCODE
