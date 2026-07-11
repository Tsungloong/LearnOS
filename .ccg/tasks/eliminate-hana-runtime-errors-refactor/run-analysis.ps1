$ErrorActionPreference = "Stop"

$root = "F:\Antigravity-Workspace\LearnOS"
$task = Join-Path $root ".ccg\tasks\eliminate-hana-runtime-errors-refactor"
$wrapper = "C:\Users\Tsung-long lee\.claude\bin\codeagent-wrapper.exe"
$toolPath = "C:\Users\Tsung-long lee\AppData\Local\Antigravity\staging;C:\Users\Tsung-long lee\AppData\Roaming\npm"

$specs = @(
  @{
    Backend = "antigravity"
    Input = Join-Path $task "analysis-antigravity.prompt"
    Output = Join-Path $task "analysis-antigravity.md"
    Progress = Join-Path $task "analysis-antigravity.progress.log"
  },
  @{
    Backend = "claude"
    Input = Join-Path $task "analysis-claude.prompt"
    Output = Join-Path $task "analysis-claude.md"
    Progress = Join-Path $task "analysis-claude.progress.log"
  }
)

$jobs = foreach ($spec in $specs) {
  Start-Job -ArgumentList $wrapper, $toolPath, $root, $spec -ScriptBlock {
    param($wrapperPath, $extraToolPath, $workingRoot, $modelSpec)

    $env:Path = "$extraToolPath;$env:Path"
    Set-Location $workingRoot
    $prompt = Get-Content -Raw -Encoding UTF8 $modelSpec.Input
    $prompt |
      & $wrapperPath --progress --backend $modelSpec.Backend - $workingRoot 2> $modelSpec.Progress |
      Out-File -FilePath $modelSpec.Output -Encoding utf8
    if ($LASTEXITCODE -ne 0) {
      throw "$($modelSpec.Backend) exited with code $LASTEXITCODE"
    }
    [PSCustomObject]@{
      Backend = $modelSpec.Backend
      ExitCode = $LASTEXITCODE
      Output = $modelSpec.Output
      Progress = $modelSpec.Progress
    }
  }
}

Wait-Job -Job $jobs | Out-Null
$results = $jobs | Receive-Job
$failed = @($jobs | Where-Object State -ne "Completed")
$jobs | Remove-Job -Force

$results
if ($failed.Count -gt 0) {
  throw "$($failed.Count) external analysis job(s) failed"
}
