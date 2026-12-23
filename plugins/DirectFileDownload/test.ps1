$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    New-Item -Force -ItemType Directory target | Out-Null
    rustc +stable --edition 2024 --test plugins/direct-file-download/src/attachment.rs -o target/attachments.exe
    if ($LASTEXITCODE) { throw 'Test build failed' }
    & ./target/attachments.exe
    if ($LASTEXITCODE) { throw 'Plugin tests failed' }

    $component = [IO.File]::ReadAllBytes((Resolve-Path 'dist/direct-file-download.wasm'))
    if ([BitConverter]::ToString($component, 0, 8) -ne '00-61-73-6D-0D-00-01-00') { throw 'Invalid component header' }
    $text = [Text.Encoding]::ASCII.GetString($component)
    foreach ($name in 'ui-handler', 'files', 'http', 'lifecycle') {
        if (!$text.Contains("sunbird:plugin/$name@0.1.0")) { throw "Missing $name" }
    }
    foreach ($name in 'native', 'gateway', 'discord', 'discord-write') {
        if ($text.Contains("sunbird:plugin/$name@0.1.0")) { throw "Unexpected $name" }
    }
    Write-Host 'Component header and interface checks passed.'
} finally {
    Pop-Location
}
