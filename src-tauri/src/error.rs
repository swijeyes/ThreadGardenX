//! Errors returned to the web view. Messages are short, fixed strings (or a
//! validation message built from fixed strings and stack-internal locations),
//! never OS error text, file paths or internals.

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AppError {
    NotFound,
    NotAFile,
    TooLarge,
    ReadFailed,
    WriteFailed,
    Invalid(String),
    InvalidUrl,
    Busy,
    NoWindow,
    Internal,
    MediaTooLarge,
    UnsupportedMedia,
    MediaMissing,
}

impl AppError {
    pub fn message(&self) -> String {
        match self {
            AppError::NotFound => "The file could not be found.".into(),
            AppError::NotAFile => "That is not a regular file.".into(),
            AppError::TooLarge => "The file is too large (limit 50 MB).".into(),
            AppError::ReadFailed => "The file could not be read.".into(),
            AppError::WriteFailed => "The file could not be saved.".into(),
            AppError::Invalid(m) => format!("This garden file is invalid: {m}"),
            AppError::InvalidUrl => "Only http and https links can be opened.".into(),
            AppError::Busy => "Another file operation is in progress.".into(),
            AppError::NoWindow => "The main window is not available.".into(),
            AppError::Internal => "Something went wrong.".into(),
            AppError::MediaTooLarge => "That media file is too large (limit 512 MB; 200 MB when dropped onto a page).".into(),
            AppError::UnsupportedMedia => "That file is not a supported video or audio file (QuickTime, MP4, M4A, MP3, AAC, WAV, WebM or Ogg).".into(),
            AppError::MediaMissing => "A media file used in this garden is missing. Remove it or import it again.".into(),
        }
    }
}

impl From<AppError> for String {
    fn from(e: AppError) -> String {
        e.message()
    }
}
