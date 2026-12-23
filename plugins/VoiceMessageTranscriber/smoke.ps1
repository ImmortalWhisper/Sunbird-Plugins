$ErrorActionPreference = "Stop"
$wave = Join-Path $PSScriptRoot ("speech-" + [guid]::NewGuid().ToString() + ".wav")
try {
    $voice = New-Object -ComObject SAPI.SpVoice
    $stream = New-Object -ComObject SAPI.SpFileStream
    $stream.Open($wave, 3, $false)
    try {
        $voice.AudioOutputStream = $stream
        $null = $voice.Speak("Please call me tomorrow morning. I have something important to tell you. Thank you very much.")
    } finally {
        $stream.Close()
    }
    & "$PSScriptRoot\.venv\Scripts\python.exe" "$PSScriptRoot\inference.py" $wave
    if ($LASTEXITCODE -ne 0) { throw "Whisper integration test failed" }
} finally {
    if (Test-Path -LiteralPath $wave) { Remove-Item -LiteralPath $wave }
}
