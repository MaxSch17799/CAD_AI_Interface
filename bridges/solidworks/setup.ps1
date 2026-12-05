# Explicit setup action. Python 3.11+ must already be installed.
$ErrorActionPreference = 'Stop'
$runtimeRoot = Join-Path $env:LOCALAPPDATA 'CAD Copilot\runtimes\solidworks'
$runtimePython = Join-Path $runtimeRoot 'Scripts\python.exe'
if (-not (Test-Path -LiteralPath $runtimePython)) {
  & python -m venv $runtimeRoot
  if ($LASTEXITCODE -ne 0) { throw 'Could not create the SOLIDWORKS Python runtime. Install Python 3.11+ first.' }
}
& $runtimePython -m pip install --disable-pip-version-check -r (Join-Path $PSScriptRoot 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'SOLIDWORKS runtime dependency installation failed.' }
Write-Output 'SOLIDWORKS modelling runtime is ready. Restart CAD Copilot and check connections.'
