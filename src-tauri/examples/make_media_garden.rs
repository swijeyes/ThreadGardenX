//! Test helper (not shipped): build a packaged garden from real media files.
use threadgardenx_lib::{media::MediaStore, model, package};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let (video, audio, out) = (&a[1], &a[2], &a[3]);
    let tmp = std::env::temp_dir().join("tgx-make-garden");
    let mut store = MediaStore::default();
    store.reset(&tmp).unwrap();
    let v = store.import_file(std::path::Path::new(video)).unwrap();
    let s = store.import_file(std::path::Path::new(audio)).unwrap();
    let json = format!(
        r#"{{"schemaVersion":1,"id":"stk-media-test","name":"Media Test","createdAt":"","updatedAt":"",
      "variables":{{}},"assets":{{}},
      "media":{{"{vid}":{vinfo},"{sid}":{sinfo}}},
      "cards":[{{"id":"c1","name":"Page 1","background":{{}},"elements":[
        {{"id":"v1","type":"video","x":20,"y":20,"w":400,"h":225,"z":1,"visible":true,"props":{{"mediaId":"{vid}","controls":true,"loop":false,"autoplay":true,"muted":true}},"events":{{}}}},
        {{"id":"a1","type":"audio","x":20,"y":270,"w":300,"h":44,"z":2,"visible":true,"props":{{"mediaId":"{sid}","controls":true,"loop":true,"autoplay":true,"muted":false}},"events":{{}}}}
      ]}}]}}"#,
        vid = v.id,
        sid = s.id,
        vinfo = serde_json::to_string(&v.info).unwrap(),
        sinfo = serde_json::to_string(&s.info).unwrap()
    );
    let stack = model::parse_stack(json.as_bytes()).unwrap();
    package::write(std::path::Path::new(out), &stack, &store).unwrap();
    store.wipe();
    println!("wrote {out}");
}
