//! Sunbird native ABI v1. Only canonical HTTPS page routes reach WinRT.
#[cfg(not(all(target_os = "windows", target_arch = "x86_64", target_env = "msvc")))]
compile_error!("OpenInApp requires x86_64-pc-windows-msvc.");
mod routes;

use routes::route;
use std::ffi::c_void;
use std::sync::atomic::{AtomicU8, Ordering};
use windows::{
    Foundation::Uri,
    System::Launcher,
    Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize, RoUninitialize},
    core::{HSTRING, Result},
};

type Reply = unsafe extern "C" fn(*mut c_void, *const u8, usize);
const IDLE: u8 = 0;
const BUSY: u8 = 1;
const SENT: u8 = 2;
const FAILED: u8 = 3;
static STATE: AtomicU8 = AtomicU8::new(IDLE);

fn handoff(target: &str) -> Result<bool> {
    let uri = Uri::CreateUri(&HSTRING::from(target))?;
    Launcher::LaunchUriAsync(&uri)?.join()
}

fn dispatch(uri: String) -> &'static str {
    if STATE.swap(BUSY, Ordering::SeqCst) == BUSY {
        return "busy";
    }
    match std::thread::Builder::new().spawn(move || {
        // SAFETY: This worker owns and balances its WinRT apartment. All
        // WinRT objects drop in handoff before this thread uninitializes.
        let sent = unsafe {
            if RoInitialize(RO_INIT_MULTITHREADED).is_ok() {
                let sent = handoff(&uri).unwrap_or(false);
                RoUninitialize();
                sent
            } else {
                false
            }
        };
        STATE.store(if sent { SENT } else { FAILED }, Ordering::SeqCst);
    }) {
        Ok(_) => "queued",
        Err(_) => {
            STATE.store(FAILED, Ordering::SeqCst);
            "failed"
        }
    }
}

/// # Safety
/// Sunbird passes an Api with a readable leading u32 ABI version.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sunbird_native_init(api: *const u32) -> i32 {
    // SAFETY: Sunbird's ABI starts with a u32 and remains valid during init.
    if !api.is_null() && unsafe { *api } == 1 {
        0
    } else {
        1
    }
}

unsafe fn convert(arg: *const u8, len: usize) -> Option<String> {
    if arg.is_null() || len > 512 {
        return None;
    }
    // SAFETY: Sunbird lends len readable bytes for this call only.
    let bytes = unsafe { std::slice::from_raw_parts(arg, len) };
    route(std::str::from_utf8(bytes).ok()?)
}

/// # Safety
/// Sunbird lends the argument bytes and a valid reply callback and slot for this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn preview(arg: *const u8, len: usize, reply: Reply, slot: *mut c_void) {
    // SAFETY: Caller supplies a valid buffer and a synchronous copying callback.
    unsafe {
        let result = convert(arg, len).unwrap_or_default();
        reply(slot, result.as_ptr(), result.len());
    }
}

/// # Safety
/// The same ABI and lifetime constraints as preview apply.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn launch(arg: *const u8, len: usize, reply: Reply, slot: *mut c_void) {
    // SAFETY: Only the owned URI moves to the worker. The reply is copied before return.
    unsafe {
        let result = convert(arg, len).map_or("invalid", dispatch);
        reply(slot, result.as_ptr(), result.len());
    }
}

/// # Safety
/// The same ABI and lifetime constraints as preview apply.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn status(_: *const u8, _: usize, reply: Reply, slot: *mut c_void) {
    let value = match STATE.load(Ordering::SeqCst) {
        BUSY => "busy",
        SENT => "sent",
        FAILED => "failed",
        _ => "idle",
    };
    // SAFETY: The callback copies a static byte string immediately.
    unsafe { reply(slot, value.as_ptr(), value.len()) };
}

#[test]
fn windows_accepts_target_syntax_without_launching() {
    // SAFETY: A Rust test runs on its own thread. Balance the successful initialization.
    unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.unwrap();
    for page in [
        "open.spotify.com/track/abc",
        "store.steampowered.com/app/123",
        "store.epicgames.com/p/game",
        "tidal.com/track/123",
        "music.apple.com/us/song/123",
        "vrchat.com/home/world/wrld_abcdef12-abcd-0000-abcd-123456789012",
        "t.me/example",
    ] {
        let target = route(&format!("https://{page}")).unwrap();
        let uri = Uri::CreateUri(&HSTRING::from(&target)).unwrap();
        assert_eq!(
            uri.SchemeName().unwrap().to_string_lossy(),
            target.split_once(':').unwrap().0
        );
    }
    // SAFETY: All test URI objects were dropped in the loop on this thread.
    unsafe { RoUninitialize() };
}
