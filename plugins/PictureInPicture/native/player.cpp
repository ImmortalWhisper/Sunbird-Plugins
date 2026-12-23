#define UNICODE
#define _UNICODE
#define NOMINMAX
#include <windows.h>
#include <mfplay.h>
#include <mfapi.h>
#include <propvarutil.h>
#include <algorithm>
#include <atomic>
#include <memory>
#include <string_view>
#include <process.h>
#include <new>

namespace {
constexpr wchar_t className[] = L"Sunbird.VideoPiP.1";
constexpr UINT statusMessage = WM_APP + 1;
std::atomic<unsigned> generation{0};
std::atomic<bool> enabled{false};
extern "C" IMAGE_DOS_HEADER __ImageBase;

// Do not hand arbitrary sites, local paths or playlist files to Windows.
bool supported(std::string_view url) {
    if (url.size() > 4096) return false;
    for (unsigned char ch : url)
        if (ch <= 32 || ch > 126 || ch == '\\' || ch == '#') return false;
    if (!url.starts_with("https://cdn.discordapp.com/attachments/") &&
        !url.starts_with("https://media.discordapp.net/attachments/")) return false;
    auto path = url.substr(0, url.find('?'));
    if (path.find("/../") != path.npos) return false;
    for (const char* ext : {".mp4", ".m4v", ".mov", ".webm", ".wmv"}) {
        size_t n = strlen(ext);
        if (!_strnicmp(path.data() + path.size() - n, ext, n)) return true;
    }
    return false;
}

enum Status { Playing, Paused, Ended, Failed, Muted };
class Events final : public IMFPMediaPlayerCallback {
    LONG refs = 1;
public:
    std::atomic<HWND> target;
    explicit Events(HWND h) : target(h) {}
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&refs); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG n = InterlockedDecrement(&refs);
        if (!n) delete this;
        return n;
    }
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        if (id != __uuidof(IUnknown) && id != __uuidof(IMFPMediaPlayerCallback)) return E_NOINTERFACE;
        *out = static_cast<IMFPMediaPlayerCallback*>(this);
        AddRef();
        return S_OK;
    }
    void STDMETHODCALLTYPE OnMediaPlayerEvent(MFP_EVENT_HEADER* e) override {
        HWND h = target.load();
        if (!h) return;
        auto notify = [&](Status s) { PostMessage(h, statusMessage, s, 0); };
        if (FAILED(e->hrEvent)) return notify(Failed);
        switch (e->eEventType) {
        case MFP_EVENT_TYPE_MEDIAITEM_CREATED: {
            auto item = MFP_GET_MEDIAITEM_CREATED_EVENT(e)->pMediaItem;
            BOOL video = FALSE;
            if (!item || FAILED(item->HasVideo(&video, nullptr)) || !video ||
                FAILED(e->pMediaPlayer->SetMediaItem(item))) notify(Failed);
            break;
        }
        case MFP_EVENT_TYPE_MEDIAITEM_SET:
            if (FAILED(e->pMediaPlayer->Play())) notify(Failed);
            break;
        case MFP_EVENT_TYPE_PLAY: notify(Playing); break;
        case MFP_EVENT_TYPE_PAUSE: notify(Paused); break;
        case MFP_EVENT_TYPE_PLAYBACK_ENDED: notify(Ended); break;
        case MFP_EVENT_TYPE_ERROR: notify(Failed); break;
        default: break;
        }
    }
};

struct Clip {
    unsigned serial;
    wchar_t url[4097];
    IMFPMediaPlayer* player = nullptr;
};

void seek(IMFPMediaPlayer* p, int seconds) {
    PROPVARIANT pos{}, length{};
    if (SUCCEEDED(p->GetPosition(MFP_POSITIONTYPE_100NS, &pos)) &&
        SUCCEEDED(p->GetDuration(MFP_POSITIONTYPE_100NS, &length)) &&
        pos.vt == VT_I8 && length.vt == VT_I8 && length.hVal.QuadPart > 0) {
        pos.hVal.QuadPart = std::clamp(pos.hVal.QuadPart + seconds * 10000000LL, 0LL, length.hVal.QuadPart - 1);
        p->SetPosition(MFP_POSITIONTYPE_100NS, &pos);
    }
    PropVariantClear(&pos);
    PropVariantClear(&length);
}

LRESULT CALLBACK procedure(HWND h, UINT msg, WPARAM w, LPARAM l) {
    if (msg == WM_NCCREATE) {
        auto create = reinterpret_cast<CREATESTRUCT*>(l);
        SetWindowLongPtr(h, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(create->lpCreateParams));
    }
    auto clip = reinterpret_cast<Clip*>(GetWindowLongPtr(h, GWLP_USERDATA));
    auto p = clip ? clip->player : nullptr;
    switch (msg) {
    case WM_TIMER:
        if (clip && clip->serial != generation.load()) PostMessage(h, WM_CLOSE, 0, 0);
        return 0;
    case statusMessage:
        switch (w) {
        case Playing: SetWindowText(h, L"PiP   |   Space  Pause     M  Mute     Arrows  Seek"); break;
        case Paused: SetWindowText(h, L"PiP   |   Space  Resume"); break;
        case Ended: SetWindowText(h, L"PiP   |   Space  Replay"); break;
        case Failed: SetWindowText(h, L"PiP   |   Cannot play this format or expired link"); break;
        case Muted: SetWindowText(h, L"PiP   |   M  Unmute"); break;
        }
        return 0;
    case WM_SIZE:
        if (p) p->UpdateVideo();
        return 0;
    case WM_PAINT: {
        PAINTSTRUCT ps{};
        HDC dc = BeginPaint(h, &ps);
        if (!p || FAILED(p->UpdateVideo())) FillRect(dc, &ps.rcPaint, (HBRUSH)GetStockObject(BLACK_BRUSH));
        EndPaint(h, &ps);
        return 0;
    }
    case WM_KEYDOWN:
        if (w == VK_ESCAPE) PostMessage(h, WM_CLOSE, 0, 0);
        else if (p && (w == VK_RIGHT || w == VK_LEFT)) seek(p, w == VK_RIGHT ? 5 : -5);
        else if (p && w == 'M') {
            BOOL muted;
            if (SUCCEEDED(p->GetMute(&muted)) && SUCCEEDED(p->SetMute(!muted)))
                PostMessage(h, statusMessage, muted ? Playing : Muted, 0);
        } else if (w != VK_SPACE) break;
        [[fallthrough]];
    case WM_LBUTTONUP:
        if (p && (msg == WM_LBUTTONUP || w == VK_SPACE)) {
            MFP_MEDIAPLAYER_STATE state;
            if (SUCCEEDED(p->GetState(&state))) {
                if (state == MFP_MEDIAPLAYER_STATE_PLAYING) p->Pause();
                else p->Play();
            }
        }
        return 0;
    case WM_CLOSE:
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProc(h, msg, w, l);
}

unsigned __stdcall run(void* arg) {
    std::unique_ptr<Clip> clip(static_cast<Clip*>(arg));
    if (clip->serial != generation.load() || FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED))) return 1;
    WNDCLASS wc{};
    wc.lpfnWndProc = procedure;
    wc.hInstance = reinterpret_cast<HINSTANCE>(&__ImageBase);
    wc.lpszClassName = className;
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    if (!RegisterClass(&wc) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) {
        CoUninitialize();
        return 1;
    }
    RECT work{};
    SystemParametersInfo(SPI_GETWORKAREA, 0, &work, 0);
    HWND h = CreateWindowEx(WS_EX_TOPMOST | WS_EX_TOOLWINDOW, className, L"PiP   |   Opening video...",
        WS_OVERLAPPEDWINDOW & ~(WS_MAXIMIZEBOX | WS_MINIMIZEBOX), work.right - 440, work.bottom - 287,
        420, 267, nullptr, nullptr, wc.hInstance, clip.get());
    if (h) {
        auto events = new(std::nothrow) Events(h);
        if (!events || FAILED(MFPCreateMediaPlayer(nullptr, FALSE, MFP_OPTION_NONE, events, h, &clip->player)) ||
            FAILED(clip->player->CreateMediaItemFromURL(clip->url, FALSE, 0, nullptr)))
            PostMessage(h, statusMessage, Failed, 0);
        if (SetTimer(h, 1, 150, nullptr) && clip->serial == generation.load()) {
#ifndef PIP_TEST
            ShowWindow(h, SW_SHOWNOACTIVATE);
#endif
            MSG event;
            while (GetMessage(&event, nullptr, 0, 0) > 0) {
                TranslateMessage(&event);
                DispatchMessage(&event);
            }
        }
        if (events) events->target.store(nullptr);
        if (auto player = clip->player) {
            clip->player = nullptr;
            player->Shutdown();
            player->Release();
        }
        if (events) events->Release();
        DestroyWindow(h);
    }
    CoUninitialize();
    return h ? 0 : 1;
}
}

#define EXPORT extern "C" __declspec(dllexport)
using Reply = void(*)(void*, const char*, size_t);

EXPORT int sunbird_native_init(const unsigned* api) {
    if (!api || *api != 1) return -1;
    enabled.store(true);
    return 0;
}

EXPORT void sunbird_native_unload() {
    enabled.store(false);
    generation.fetch_add(1);
}

EXPORT void play_video(const char* bytes, size_t size, Reply reply, void* slot) {
    if (!enabled.load() || !bytes || !supported({bytes, size})) return reply(slot, "invalid", 7);
    auto clip = new(std::nothrow) Clip{};
    if (!clip) return reply(slot, "failed", 6);
    clip->serial = generation.fetch_add(1) + 1;
    std::copy_n(bytes, size, clip->url);
    if (enabled.load()) {
        if (auto thread = _beginthreadex(nullptr, 0, run, clip, 0, nullptr)) {
            CloseHandle(reinterpret_cast<HANDLE>(thread));
            return reply(slot, "ok", 2);
        }
    }
    delete clip;
    reply(slot, "failed", 6);
}

EXPORT void close_video(const char*, size_t, Reply reply, void* slot) {
    generation.fetch_add(1);
    reply(slot, "ok", 2);
}
