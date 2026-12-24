# One-command quality gate: types, lint, tests, build, smoke tests, audit.
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  'Imago: gate' | Tee-Object -FilePath check.log
  $steps = @(
    @('run', 'typecheck'), @('run', 'lint'), @('run', 'test'), @('run', 'build'), @('run', 'smoke'),
    @('audit', '--omit=dev', '--audit-level=high')
  )
  foreach ($step in $steps) {
    "== npm $($step -join ' ')" | Tee-Object -FilePath check.log -Append
    # Windows PowerShell wraps native stderr (including warnings) as errors.
    $ErrorActionPreference = 'Continue'
    & npm.cmd @step 2>&1 | ForEach-Object { $_.ToString() } | Tee-Object -FilePath check.log -Append
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($code -ne 0) { "FAILED: npm $($step -join ' ') (exit $code)" | Tee-Object -FilePath check.log -Append; exit $code }
  }
  'ALL CHECKS PASSED' | Tee-Object -FilePath check.log -Append
} finally {
  Pop-Location
}
