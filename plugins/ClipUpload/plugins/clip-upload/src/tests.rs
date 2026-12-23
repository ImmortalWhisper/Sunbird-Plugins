use super::*;
use futures::executor::block_on;
use std::cell::RefCell;

fn atom(kind: &[u8], data: &[u8]) -> Vec<u8> {
    [&((8 + data.len()) as u32).to_be_bytes()[..], kind, data].concat()
}
fn sample() -> Vec<u8> {
    let track = atom(b"trak", &atom(b"mdia", &atom(b"hdlr", b"12345678vide")));
    let movie = atom(b"moov", &track);
    [
        atom(b"ftyp", b"isom"),
        movie,
        atom(b"mdat", b"frame"),
        atom(b"uuid", &CLIP_ID[4..]),
    ]
    .concat()
}
fn issued() -> Value {
    json!({"attachments":[{"upload_url": format!("{BUCKET}demo/clip.mp4?test"),"upload_filename":"demo/clip.mp4"}]})
}
#[test]
fn rejects_invalid_media() {
    let mut file = sample();
    assert_eq!(clip_date(&file, 1000).unwrap(), "1970-01-01T00:00:01Z");
    file.pop();
    assert!(clip_date(&file, 0).is_err());
    for i in 0..file.len() {
        assert!(clip_date(&file[..i], 1).is_err())
    }
    for bad in [
        b"junk".as_slice(),
        &[0xff; 20],
        &[0; 20],
        &vec![0; MAX_BYTES + 1],
    ] {
        assert!(clip_date(bad, 0).is_err());
    }
    let mut audio = sample();
    let index = audio.windows(4).position(|w| w == b"vide").unwrap();
    audio[index..index + 4].copy_from_slice(b"soun");
    assert!(clip_date(&audio, 0).is_err());
}
#[test]
fn pins_destination() {
    let mut value = issued();
    assert!(slot(&value).is_some());
    for url in [
        "https://other.invalid/demo/clip.mp4?test".to_owned(),
        format!("{BUCKET}other/clip.mp4?test"),
        format!("{BUCKET}demo/clip.mp4?x#y"),
        format!("{BUCKET}../clip.mp4?test"),
    ] {
        value["attachments"][0]["upload_url"] = json!(url);
        assert!(slot(&value).is_none());
    }
}
#[derive(Default)]
struct Fixture {
    cancel: bool,
    fail: bool,
    switched: bool,
    trace: RefCell<Vec<String>>,
}
impl Service for Fixture {
    fn here(&self) -> bool {
        !(self.switched && self.trace.borrow().len() >= 2)
    }
    async fn confirm(&self, text: String) -> bool {
        assert!(text.contains("channel 7"));
        self.trace.borrow_mut().push("confirm".into());
        !self.cancel
    }
    async fn post(&self, path: String, body: Value) -> Result<Value, String> {
        self.trace.borrow_mut().push(path.clone());
        if path.ends_with("/attachments") {
            assert_eq!(body["files"][0]["file_size"], sample().len());
            assert_eq!(body["files"][0]["is_clip"], true);
            return Ok(issued());
        }
        let file = &body["attachments"][0];
        assert_eq!(file["is_clip"], true);
        assert_eq!(file["clip_participant_ids"], json!(["42"]));
        assert_eq!(file["uploaded_filename"], "demo/clip.mp4");
        assert_eq!(file["title"], "Replay");
        Ok(json!({"attachments":[{"flags":1}]}))
    }
    async fn put(&self, url: String, video: Vec<u8>) -> Result<(), String> {
        assert_eq!(url, format!("{BUCKET}demo/clip.mp4?test"));
        assert_eq!(video, sample());
        self.trace.borrow_mut().push("put".into());
        if self.fail {
            Err("failed".into())
        } else {
            Ok(())
        }
    }
}
fn run(mock: &Fixture) -> Result<&'static str, String> {
    block_on(share(mock, 7, 42, sample(), "Replay", 1000))
}
#[test]
fn no_write_when_cancelled() {
    let mock = Fixture {
        cancel: true,
        ..Default::default()
    };
    assert_eq!(run(&mock).unwrap(), "Cancelled.");
    assert_eq!(mock.trace.into_inner(), ["confirm"]);
}
#[test]
fn no_message_after_failed_put_or_context_switch() {
    for switched in [true, false] {
        let mock = Fixture {
            switched,
            fail: true,
            ..Default::default()
        };
        assert!(run(&mock).is_err());
        assert_eq!(mock.trace.into_inner().len(), if switched { 2 } else { 3 });
    }
}
#[test]
fn posting_order() {
    let mock = Fixture::default();
    assert_eq!(run(&mock).unwrap(), "Clip sent.");
    assert_eq!(
        mock.trace.into_inner(),
        [
            "confirm",
            "/channels/7/attachments",
            "put",
            "/channels/7/messages"
        ]
    );
}
