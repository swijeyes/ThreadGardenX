//! External URL validation. Only absolute `http:` / `https:` URLs with a host
//! and no embedded credentials are ever opened.

use url::Url;

use crate::model::MAX_URL_LEN;

pub fn parse_web_url(input: &str) -> Option<Url> {
    if input.len() > MAX_URL_LEN || input.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let url = Url::parse(input).ok()?;
    if !matches!(url.scheme(), "http" | "https") {
        return None;
    }
    if url.host_str().is_none_or(str::is_empty) {
        return None;
    }
    if !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    Some(url)
}

#[cfg(test)]
mod tests {
    use super::parse_web_url;

    #[test]
    fn accepts_web_urls() {
        assert!(parse_web_url("https://example.com/a?b=c#d").is_some());
        assert!(parse_web_url("http://example.com").is_some());
    }

    #[test]
    fn rejects_everything_else() {
        for u in [
            "javascript:alert(1)",
            "data:text/html,<b>x</b>",
            "file:///etc/passwd",
            "ftp://example.com",
            "https://user:pw@example.com",
            "https://",
            "//example.com",
            "example.com",
            "https://exa mple.com",
            "https://example.com/\n",
            "tauri://localhost",
            "",
        ] {
            assert!(parse_web_url(u).is_none(), "{u}");
        }
        assert!(parse_web_url(&format!("https://e.com/{}", "a".repeat(3000))).is_none());
    }
}
