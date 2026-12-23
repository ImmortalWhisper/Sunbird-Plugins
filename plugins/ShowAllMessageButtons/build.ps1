# Run from PowerShell 7 with Git, Rustup and Binaryen installed.
$ErrorActionPreference = 'Stop'
$revision = '3b302f7453b153f6c09f8a2223ecf631cc49bb5b'
$sdk = Join-Path $PSScriptRoot '.sunbird'
$plugin = Join-Path $PSScriptRoot 'plugins/show-all-message-buttons-win'
$out = Join-Path $PSScriptRoot 'dist'

function Invoke-Checked {
    param([string]$Tool)
    & $Tool @args
    if ($LASTEXITCODE -ne 0) { throw "$Tool exited with $LASTEXITCODE" }
}

if (!$env:WASM_OPT) { Get-Command wasm-opt -ErrorAction Stop | Out-Null }
if (!(Test-Path -LiteralPath "$sdk/.git")) {
    Invoke-Checked git init --quiet $sdk
}
if (!(Test-Path -LiteralPath "$sdk/crates/sdk/Cargo.toml")) {
    Invoke-Checked git -C $sdk fetch --depth=1 https://github.com/sunbird-tools/sunbird.git $revision
    Invoke-Checked git -C $sdk checkout --detach $revision
}
if ((git -C $sdk rev-parse HEAD) -ne $revision) {
    throw "Expected Sunbird $revision in .sunbird. Use a fresh checkout of this plugin."
}

Push-Location $sdk
try {
    Invoke-Checked cargo +stable run --locked -p plugin-pack '--' $plugin --out $out
} finally {
    Pop-Location
}
Get-FileHash -LiteralPath "$out/show-all-message-buttons-win.wasm" -Algorithm SHA256
