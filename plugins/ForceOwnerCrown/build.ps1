# Run from PowerShell 7 with Git, Rustup and Binaryen installed.
$ErrorActionPreference = 'Stop'
$revision = '2f4b403f883eb9c4ec4b554dd13e7f0cd372a3a3'
$sdk = Join-Path $PSScriptRoot '.sunbird'
$plugin = Join-Path $PSScriptRoot 'plugins/force-owner-crown'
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
if ((git -C $sdk rev-parse --verify --quiet HEAD) -ne $revision) {
    if (git -C $sdk status --porcelain --untracked-files=no) {
        throw "The SDK checkout has local edits. Preserve them before updating .sunbird."
    }
    Invoke-Checked git -C $sdk fetch --depth=1 https://github.com/ImmortalWhisper/sunbird.git $revision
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
Get-FileHash -LiteralPath "$out/force-owner-crown.wasm" -Algorithm SHA256
