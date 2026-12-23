#define PIP_TEST
#include "player.cpp"
#include <cassert>
#include <cstdio>
#include <string>

// Build the same player with the preview window hidden. The local fixture
// enters directly at run(), never through the public URL-only export.
int wmain(int argc, wchar_t** argv) {
    assert(argc == 2);
    assert(supported("https://cdn.discordapp.com/attachments/1/2/Example.MP4?x=123"));
    assert(supported("https://media.discordapp.net/attachments/1/2/a.mov"));
    assert(!supported("https://cdn.discordapp.com.example/attachments/1/2/a.mp4"));
    assert(!supported("file:///test.mp4"));
    assert(!supported("https://cdn.discordapp.com/attachments/../file.mp4"));
    assert(!supported("https://cdn.discordapp.com/attachments/1/2/m.m3u8?x=.mp4"));
    assert(!supported("https://cdn.discordapp.com/attachments/1/2/a\n.mp4"));
    unsigned api = 1;
    assert(!sunbird_native_init(&api));
    auto clip = new Clip{};
    wcscpy_s(clip->url, argv[1]);
    HANDLE thread = reinterpret_cast<HANDLE>(_beginthreadex(nullptr, 0, run, clip, 0, nullptr));
    assert(thread);
    HWND h = nullptr;
    auto waitTitle = [&](const wchar_t* text) {
        wchar_t title[256]{};
        for (int i = 0; i < 100; ++i) {
            Sleep(75);
            h = FindWindow(className, nullptr);
            DWORD pid = 0;
            if (!h || !GetWindowThreadProcessId(h, &pid) || pid != GetCurrentProcessId()) continue;
            GetWindowText(h, title, 256);
            if (wcsstr(title, text)) return true;
            if (wcsstr(title, L"Cannot")) break;
        }
        wprintf(L"Did not reach %ls, last state %ls\n", text, title);
        return false;
    };
    bool ok = waitTitle(L"Pause");
    if (ok) {
        ok = (GetWindowLongPtr(h, GWL_EXSTYLE) & WS_EX_TOPMOST) != 0;
        PostMessage(h, WM_KEYDOWN, VK_SPACE, 0);
        ok = ok && waitTitle(L"Resume");
        PostMessage(h, WM_KEYDOWN, VK_RIGHT, 0);
        Sleep(150);
        PostMessage(h, WM_LBUTTONUP, 0, 0);
        ok = ok && waitTitle(L"Pause");
    }
    sunbird_native_unload();
    ok = WaitForSingleObject(thread, 5000) == WAIT_OBJECT_0 && ok;
    CloseHandle(thread);
    puts(ok ? "PASS playback, topmost flag, pause, seek command, resume and unload" : "FAIL player");
    return ok ? 0 : 1;
}
