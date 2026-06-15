$ErrorActionPreference = "Stop"
$workspace = "D:\codex-workspace\myteacher"
$logDir = Join-Path $workspace "build\p0-smoke-logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$out = Join-Path $logDir "dev-renderer.out.log"
$err = Join-Path $logDir "dev-renderer.err.log"
$inner = "npm.cmd run dev:renderer -- --host 127.0.0.1 >> `"$out`" 2>> `"$err`""
cmd.exe /d /s /c "start `"hana-dev-renderer`" /D `"$workspace`" /MIN cmd.exe /d /s /c `"$inner`""
Start-Sleep -Seconds 8
netstat -ano | Select-String ":5173"
Get-Content -Path $out -Tail 80 -ErrorAction SilentlyContinue
Get-Content -Path $err -Tail 80 -ErrorAction SilentlyContinue
