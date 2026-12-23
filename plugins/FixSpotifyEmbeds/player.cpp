#define NOMINMAX
#include <windows.h>
#include <commctrl.h>
#include <shlobj.h>
#include <mmdeviceapi.h>
#include <audiopolicy.h>
#include <wrl.h>
#include <WebView2.h>
#include <WebView2EnvironmentOptions.h>
#include <atomic>
#include <memory>
#include <string>
#include <string_view>
#include <thread>
#include <cstdio>
#include <algorithm>

using Microsoft::WRL::ComPtr;
using Microsoft::WRL::Callback;
using Microsoft::WRL::Make;


static std::atomic_bool busy;
static std::atomic_uint epoch;

static bool valid(std::string_view path) {
    auto split = path.find('/');
    auto kind = path.substr(0, split);
    if (kind != "track" && kind != "episode" && kind != "album" &&
        kind != "playlist" && kind != "artist" && kind != "show") return false;
    if (split == path.npos || path.size() != split + 23) return false;
    for (char c : path.substr(split+1)) {
        if (!(c >= 'a' && c <= 'z') && !(c >= 'A' && c <= 'Z') &&
            !(c >= '0' && c <= '9')) return false;
    }
    return true;
}

// Never attach to a system, cross-process or unrelated audio session.
template<class Owns>
static ComPtr<ISimpleAudioVolume> activeVolume(Owns owns) {
    ComPtr<IMMDeviceEnumerator> devices;
    ComPtr<IMMDevice> device;
    ComPtr<IAudioSessionManager2> manager;
    ComPtr<IAudioSessionEnumerator> sessions;
    int count = 0;
    if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                                IID_PPV_ARGS(&devices))) ||
        FAILED(devices->GetDefaultAudioEndpoint(eRender, eMultimedia, &device)) ||
        FAILED(device->Activate(__uuidof(IAudioSessionManager2), CLSCTX_ALL,
                                nullptr, &manager)) ||
        FAILED(manager->GetSessionEnumerator(&sessions)) ||
        FAILED(sessions->GetCount(&count))) return {};
    for (int i = 0; i < count; i++) {
        ComPtr<IAudioSessionControl> session;
        ComPtr<IAudioSessionControl2> control;
        AudioSessionState state{};
        DWORD pid = 0;
        if (FAILED(sessions->GetSession(i, &session)) ||
            FAILED(session->GetState(&state)) || state != AudioSessionStateActive ||
            FAILED(session.As(&control)) || control->GetProcessId(&pid) != S_OK ||
            !pid || !owns(pid)) continue;
        ComPtr<ISimpleAudioVolume> result;
        if (SUCCEEDED(control.As(&result))) return result;
    }
    return {};
}

#ifdef PLAYER_TEST
static int testStatus = 1;
#endif

struct Player : std::enable_shared_from_this<Player> {
    HWND window{}, slider{}, label{};
    ComPtr<ICoreWebView2Environment10> environment;
    ComPtr<ICoreWebView2Controller> controller;
    ComPtr<ICoreWebView2> browser;
    std::wstring url, folder;
    unsigned generation;
    bool failed = false;
    bool ready = false;

    void error(int stage) {
        (void)stage;
#ifdef PLAYER_TEST
        printf("Offline player error at line %d\n", stage);
#endif
        if (!window) return;
        failed = true;
        EnableWindow(slider, FALSE);
        SetWindowText(label, L"Player unavailable. Check WebView2 and your connection.");
#ifdef PLAYER_TEST
        PostMessage(window, WM_CLOSE, 0, 0);
#endif
    }

    void layout() {
        RECT box{};
        GetClientRect(window, &box);
        int top = std::max(0L, box.bottom - 66);
        MoveWindow(label, 12, top + 4, std::max(0L, box.right - 24), 22, TRUE);
        MoveWindow(slider, 6, top + 28, std::max(0L, box.right - 12), 30, TRUE);
        if (controller) controller->put_Bounds({0, 0, box.right, top});
    }

    bool ownsProcess(DWORD pid) {
        ComPtr<ICoreWebView2ProcessInfoCollection> processes;
        UINT count{};
        if (FAILED(environment->GetProcessInfos(&processes)) ||
            FAILED(processes->get_Count(&count))) return false;
        for (UINT i = 0; i < count; i++) {
            ComPtr<ICoreWebView2ProcessInfo> info;
            int id = 0;
            if (SUCCEEDED(processes->GetValueAtIndex(i, &info)) &&
                SUCCEEDED(info->get_ProcessId(&id)) && id > 0 &&
                static_cast<DWORD>(id) == pid) return true;
        }
        return false;
    }

    void syncVolume(bool change) {
        if (failed || !ready || !environment) return;
        auto volume = activeVolume([this](DWORD pid) { return ownsProcess(pid); });
        float value = 0;
        if (volume && change) {
            auto pos = SendMessage(slider, TBM_GETPOS, 0, 0);
            if (FAILED(volume->SetMasterVolume(static_cast<float>(pos) / 100.f, nullptr))) {
                SetWindowText(label, L"Could not change player volume");
                return;
            }
        }
        if (!volume || FAILED(volume->GetMasterVolume(&value))) {
            EnableWindow(slider, FALSE);
            SetWindowText(label, L"Press Play to enable volume on the default output");
            return;
        }
        int percent = static_cast<int>(100 * value + 0.5f);
        SendMessage(slider, TBM_SETPOS, TRUE, percent);
        EnableWindow(slider, TRUE);
        wchar_t text[64];
        swprintf_s(text, L"Spotify embed volume   %d%%", percent);
        SetWindowText(label, text);
    }

    HRESULT attach(ICoreWebView2Controller* created) {
        controller = created;
        layout();
        ComPtr<ICoreWebView2Settings> settings;
        ComPtr<ICoreWebView2_4> web4;
        if (!controller || FAILED(controller->get_CoreWebView2(&browser)) ||
            FAILED(browser.As(&web4)) || FAILED(browser->get_Settings(&settings))) return E_FAIL;
        settings->put_AreHostObjectsAllowed(FALSE);
        settings->put_IsWebMessageEnabled(FALSE);
        settings->put_AreDefaultContextMenusEnabled(FALSE);
        settings->put_AreDevToolsEnabled(FALSE);
        EventRegistrationToken token{};
        if (FAILED(browser->add_NavigationStarting(
            Callback<ICoreWebView2NavigationStartingEventHandler>(
            [allow = url](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* args) {
                LPWSTR uri{};
                const bool ok = SUCCEEDED(args->get_Uri(&uri)) && uri && allow == uri;
                CoTaskMemFree(uri);
                return args->put_Cancel(!ok);
            }).Get(), &token))) return E_FAIL;
        if (FAILED(browser->add_NewWindowRequested(
            Callback<ICoreWebView2NewWindowRequestedEventHandler>(
            [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) {
                return args->put_Handled(TRUE);
            }).Get(), &token))) return E_FAIL;
        if (FAILED(browser->add_PermissionRequested(
            Callback<ICoreWebView2PermissionRequestedEventHandler>(
            [](ICoreWebView2*, ICoreWebView2PermissionRequestedEventArgs* args) {
                return args->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);
            }).Get(), &token))) return E_FAIL;
        if (FAILED(web4->add_DownloadStarting(
            Callback<ICoreWebView2DownloadStartingEventHandler>(
            [](ICoreWebView2*, ICoreWebView2DownloadStartingEventArgs* args) {
                return args->put_Cancel(TRUE);
            }).Get(), &token))) return E_FAIL;
        auto nav = browser->add_NavigationCompleted(
            Callback<ICoreWebView2NavigationCompletedEventHandler>(
            [weak = weak_from_this()](ICoreWebView2*, ICoreWebView2NavigationCompletedEventArgs* args) {
                auto self = weak.lock();
                if (!self || !self->window) return S_OK;
                BOOL ok{};
                args->get_IsSuccess(&ok);
                if (!ok && !self->ready) self->error(__LINE__);
                if (ok) {
                    self->ready = true;
                    self->syncVolume(false);
#ifdef PLAYER_TEST
                    UINT32 pid{};
                    if (SUCCEEDED(self->browser->get_BrowserProcessId(&pid)) &&
                        self->ownsProcess(pid) && !self->ownsProcess(GetCurrentProcessId())) {
                        testStatus = 0;
                    }
                    PostMessage(self->window, WM_CLOSE, 0, 0);
#endif
                }
                return S_OK;
            }).Get(), &token);
        if (FAILED(nav)) return E_FAIL;
        controller->put_IsVisible(TRUE);
        return browser->Navigate(url.c_str());
    }

    HRESULT init(ICoreWebView2Environment* env) {
        if (!env || FAILED(env->QueryInterface(IID_PPV_ARGS(&environment)))) return E_FAIL;
        LPWSTR actual{};
        bool same = SUCCEEDED(environment->get_UserDataFolder(&actual)) &&
                    actual && _wcsicmp(actual, folder.c_str()) == 0;
        CoTaskMemFree(actual);
        if (!same) return E_FAIL;
        ComPtr<ICoreWebView2ControllerOptions> options;
        if (FAILED(environment->CreateCoreWebView2ControllerOptions(&options)) ||
            FAILED(options->put_IsInPrivateModeEnabled(TRUE))) return E_FAIL;
        return environment->CreateCoreWebView2ControllerWithOptions(window, options.Get(),
            Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
            [weak = weak_from_this()](HRESULT result, ICoreWebView2Controller* ctrl) {
                auto self = weak.lock();
                if (self && self->window && FAILED(result)) self->error(__LINE__);
                else if (self && self->window && FAILED(self->attach(ctrl)))
                    self->error(__LINE__);
                return S_OK;
            }).Get());
    }

    HRESULT open() {
        PWSTR root{};
        if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &root))) return E_FAIL;
        folder = std::wstring(root) + L"\\FixSpotifyEmbeds\\WebView2";
#ifdef PLAYER_TEST
        wchar_t build[2048]{};
        GetCurrentDirectory(2048, build);
        folder = std::wstring(build) + L"\\OfflineTest";
#endif
        CoTaskMemFree(root);
        auto options = Make<CoreWebView2EnvironmentOptions>();
        if (!options || FAILED(options->put_ExclusiveUserDataFolderAccess(TRUE))) return E_FAIL;
        return CreateCoreWebView2EnvironmentWithOptions(nullptr, folder.c_str(), options.Get(),
            Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
            [weak = weak_from_this()](HRESULT result, ICoreWebView2Environment* env) {
                auto self = weak.lock();
                if (self && self->window && FAILED(result)) self->error(__LINE__);
                else if (self && self->window && FAILED(self->init(env)))
                    self->error(__LINE__);
                return S_OK;
            }).Get());
    }
};

static LRESULT CALLBACK receive(HWND window, UINT message, WPARAM w, LPARAM l) {
    auto* player = reinterpret_cast<Player*>(GetWindowLongPtr(window, GWLP_USERDATA));
    if (!player) return DefWindowProc(window, message, w, l);
    switch (message) {
    case WM_SIZE:
        player->layout();
        return 0;
    case WM_HSCROLL:
        if (reinterpret_cast<HWND>(l) == player->slider) player->syncVolume(true);
        return 0;
    case WM_TIMER:
        if (player->generation != epoch || w == 2) DestroyWindow(window);
        else player->syncVolume(false);
        return 0;
    case WM_DESTROY:
        SetWindowLongPtr(window, GWLP_USERDATA, 0);
        player->window = nullptr;
        if (player->controller) player->controller->Close();
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProc(window, message, w, l);
}

static void run(std::string path, unsigned generation) {
    INITCOMMONCONTROLSEX controls{sizeof(controls), ICC_BAR_CLASSES};
    if (!InitCommonControlsEx(&controls)) return;
    auto player = std::make_shared<Player>();
    player->generation = generation;
    player->url = L"https://open.spotify.com/embed/" + std::wstring(path.begin(), path.end());
#ifdef PLAYER_TEST
    player->url = L"data:text/html,OfflineTest";
#endif
    WNDCLASS cls{};
    cls.lpfnWndProc = receive;
    cls.hInstance = GetModuleHandle(nullptr);
    cls.hCursor = LoadCursor(nullptr, IDC_ARROW);
    cls.hbrBackground = GetSysColorBrush(COLOR_BTNFACE);
    cls.lpszClassName = L"SunbirdFixSpotifyEmbeds1";
    if (!RegisterClass(&cls)) return;
    HWND window = CreateWindow(cls.lpszClassName, L"Spotify embed", WS_OVERLAPPEDWINDOW,
        CW_USEDEFAULT, CW_USEDEFAULT, 540, 502, nullptr, nullptr, cls.hInstance, nullptr);
    if (window) {
        player->window = window;
        SetWindowLongPtr(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(player.get()));
        player->label = CreateWindow(L"STATIC", L"Opening Spotify...", WS_VISIBLE | WS_CHILD,
            0,0,0,0,window,nullptr,cls.hInstance,nullptr);
        player->slider = CreateWindow(TRACKBAR_CLASS, L"Volume", WS_CHILD | WS_VISIBLE |
            WS_TABSTOP | TBS_NOTICKS | WS_DISABLED, 0,0,0,0,window,nullptr,cls.hInstance,nullptr);
        SendMessage(player->slider, TBM_SETRANGE, TRUE, MAKELONG(0,100));
        player->layout();
#ifndef PLAYER_TEST
        ShowWindow(window, SW_SHOWNORMAL);
#else
        SetTimer(window, 2, 15000, nullptr);
#endif
        if (!SetTimer(window, 1, 400, nullptr)) DestroyWindow(window);
        else if (FAILED(player->open())) player->error(__LINE__);
        MSG msg{};
        while (GetMessage(&msg, nullptr, 0, 0) > 0) {
            TranslateMessage(&msg);
            DispatchMessage(&msg);
        }
        if (player->window) DestroyWindow(window);
    }
    UnregisterClass(cls.lpszClassName, cls.hInstance);
}

using Reply = void (*)(void*, const char*, size_t);
extern "C" __declspec(dllexport) int sunbird_native_init(const unsigned* api) {
    return api && *api == 1 ? 0 : 1;
}
extern "C" __declspec(dllexport) void sunbird_native_unload() { ++epoch; }

extern "C" __declspec(dllexport) void open_player(
    const char* arg, size_t len, Reply reply, void* slot) {
    if (!reply) return;
    if (!arg || len > 32 || !valid({arg,len})) return reply(slot,"invalid",7);
    if (busy.exchange(true)) return reply(slot,"busy",4);
    try {
        std::thread([path = std::string(arg,len), generation = epoch.load()]() {
            if (SUCCEEDED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED))) {
                run(path, generation);
                CoUninitialize();
            }
            busy = false;
        }).detach();
        reply(slot,"ok",2);
    } catch (...) {
        busy = false;
        reply(slot,"error",5);
    }
}

#ifdef PLAYER_TEST
#include <cassert>
#include <audioclient.h>
static void checkAudio() {
    ComPtr<IMMDeviceEnumerator> devices;
    ComPtr<IMMDevice> output;
    ComPtr<IAudioClient> client;
    WAVEFORMATEX* format{};
    if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                                IID_PPV_ARGS(&devices))) ||
        FAILED(devices->GetDefaultAudioEndpoint(eRender, eMultimedia, &output)) ||
        FAILED(output->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, &client)) ||
        FAILED(client->GetMixFormat(&format))) {
        puts("SKIP audio: no default output");
        return;
    }
    GUID key{};
    assert(SUCCEEDED(CoCreateGuid(&key)));
    auto hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_NOPERSIST,
                                  1000000, 0, format, &key);
    CoTaskMemFree(format);
    assert(SUCCEEDED(hr));
    assert(SUCCEEDED(client->Start()));
    Sleep(100);
    assert(!activeVolume([](DWORD){ return false; }));
    auto volume = activeVolume([](DWORD pid){ return pid == GetCurrentProcessId(); });
    assert(volume);
    float level{};
    assert(SUCCEEDED(volume->SetMasterVolume(0.35f, nullptr)));
    assert(SUCCEEDED(volume->GetMasterVolume(&level)));
    assert(level >= 0.349f && level <= 0.351f);
    client->Stop();
    puts("Silent private audio session and volume passed");
}

int main() {
    unsigned abi = 1;
    assert(sunbird_native_init(&abi) == 0);
    assert(sunbird_native_init(nullptr) != 0);
    assert(valid("track/0123456789abcdef012345"));
    assert(!valid("track/0123456789abcdef012345?foo"));
    assert(!valid("track/0123456789abcdef01234/"));
    assert(!valid("unsupported/0123456789abcdef012345"));
    assert(!valid("artist"));
    assert(SUCCEEDED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED)));
    checkAudio();
    run("track/0123456789abcdef012345", 0);
    CoUninitialize();
    puts(testStatus ? "WebView2 test failed" : "Offline WebView2 test passed");
    return testStatus;
}
#endif
