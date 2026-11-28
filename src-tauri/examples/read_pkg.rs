fn main() {
    let p = std::env::args().nth(1).unwrap();
    let staging = std::env::temp_dir().join("tgx-read-test");
    match threadgardenx_lib::package::read(std::path::Path::new(&p), &staging) {
        Ok((s, e)) => println!("OK: {} pages, {} media", s.cards.len(), e.len()),
        Err(e) => println!("ERR: {}", e.message()),
    }
    let _ = std::fs::remove_dir_all(staging);
}
