[CmdletBinding(DefaultParameterSetName='Artifact')]
param(
    [Parameter(Mandatory, ParameterSetName='Lifecycle')][string]$Harness,
    [Parameter(Mandatory, ParameterSetName='Lifecycle')][string]$StandIn,
    [Parameter(Mandatory, ParameterSetName='Lifecycle')][string]$Events
)
$ErrorActionPreference = 'Stop'
$folder = Join-Path $PSScriptRoot 'dist'
$path = Join-Path $folder 'no-typing-animation.wasm'
$bytes = [IO.File]::ReadAllBytes($path)
if ($bytes.Length -lt 8 -or [Convert]::ToHexString($bytes, 0, 8) -ne '0061736D0D000100') {
    throw 'Expected a WebAssembly component.'
}
$text = [Text.Encoding]::ASCII.GetString($bytes)
foreach ($required in 'sunbird:plugin/lifecycle', 'sunbird:plugin/tweaks', 'windows-x86_64', 'no-animation-typing-dots') {
    if (!$text.Contains($required)) { throw "Missing component marker $required" }
}
Write-Output 'Component checks passed.'
if ($PSCmdlet.ParameterSetName -eq 'Lifecycle') {
    $trace = & $Harness $StandIn $Events $folder windows no-typing-animation
    if ($LASTEXITCODE -ne 0) { throw "Plugin harness failed. $trace" }
    if ($trace -notcontains 'on') { throw "Expected an enabled plugin. $trace" }
    if (@($trace | Where-Object { $_ -match '^take .+ NoAnimationTypingDots$' }).Count -ne 2) {
        throw "Expected a typing dots request on both starts. $trace"
    }
    Write-Output 'Lifecycle check passed.'
}
