# Standalone read-only check. Desktop worker retains document identities.
& (Join-Path $PSScriptRoot 'worker.ps1') -Once
