$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$version = "1.0.4402.50"
$hash = "CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B"
New-Item -ItemType Directory -Force build | Out-Null
if (!(Test-Path build/webview.zip)) {
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile build/webview.zip
}
if ((Get-FileHash build/webview.zip).Hash -ne $hash) { throw "Wrong WebView2 package" }
Expand-Archive build/webview.zip -DestinationPath build/wv -Force
if (!(Get-Command cl.exe -ErrorAction SilentlyContinue)) {
    $vs = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products "*" -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (!$vs) { throw "Install Visual Studio with Desktop development with C++" }
    & "$vs\Common7\Tools\Launch-VsDevShell.ps1" -Arch amd64 -HostArch amd64 -SkipAutomaticLocation
}
Set-Location "$PSScriptRoot/build"
$compile = @('/nologo','/std:c++20','/MT','/O2','/EHsc','/W4','/DUNICODE','/D_UNICODE','/Iwv/build/native/include','../player.cpp','wv/build/native/x64/WebView2LoaderStatic.lib','ole32.lib','user32.lib','shlwapi.lib','version.lib','comctl32.lib','shell32.lib','advapi32.lib')
& cl.exe @compile /DPLAYER_TEST /Fetest.exe
if ($LASTEXITCODE) { throw 'Test compilation failed' }
& ./test.exe
if ($LASTEXITCODE) { throw 'Offline tests failed' }
& cl.exe @compile /LD /FeSpotifyPlayer.dll /link /Brepro
if ($LASTEXITCODE) { throw 'DLL compilation failed' }
$sum = (Get-FileHash SpotifyPlayer.dll).Hash.ToLowerInvariant()
(Get-Content -Raw ../plugin.js).Replace("BUILT_SHA256",$sum) | Set-Content -NoNewline -Encoding utf8 fix-spotify-embeds.js
node --test ../plugin.test.cjs
if ($LASTEXITCODE) { throw 'JS tests failed' }
