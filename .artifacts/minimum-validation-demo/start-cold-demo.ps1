$ErrorActionPreference = 'Stop'
$env:LEARNOS_HOME = 'F:\Antigravity-Workspace\LearnOS\.cache\learnos-min-demo-20260711-0015'
$env:HANA_HOME = $env:LEARNOS_HOME
$env:LEARNOS_IMPORT_HANA_HOME = '0'
Set-Location -LiteralPath 'F:\Antigravity-Workspace\LearnOS'
& 'C:\Program Files\nodejs\node.exe' 'scripts\dev-web.js'
