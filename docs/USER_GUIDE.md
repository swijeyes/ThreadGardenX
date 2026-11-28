# ThreadGardenX user guide

A **garden** is a document made of **pages**. Each page holds **elements**:
text, buttons, images, input fields, lists and invisible link hotspots.
Elements connect pages with threads and run simple actions.

## The two layouts

- **Classic** (View > Layout > Classic, Cmd/Ctrl+1): tools on the left, the
  page in the middle, the inspector on the right, page navigation below.
- **Garden Map** (Cmd/Ctrl+2): the page list on the left, the page editor in the
  middle, and a map of the threads between pages on the right. Drag pages on the map to
  arrange them; click a thread to jump to the element that makes it.

## Building a page

- Click a tool to add an element (or drag it onto the page). Drag to move,
  pull the handles to resize, double-click text or a button to edit it in
  place. Arrow keys nudge (Shift = 10 px, Alt/Option = resize); Delete
  removes; Tab cycles through elements; Esc deselects.
- Click **Clipart…** in the tools to add one of 25 retro, 90s-style pictures at
  64, 128 (default) or 180 px. Clipart is an ordinary image once placed.
- Click **Video / audio…** (or **Garden > Add Video or Audio…**) to add QuickTime,
  MP4, M4A, MP3, AAC, WAV, WebM or Ogg media, or drop a media file onto the
  page. Video and audio have player controls, autoplay, loop and mute options,
  and the **Play / pause media** action controls them from buttons.
- Gardens with video or audio are saved as a single packaged file (same
  `.threadgardenx` extension) that contains the media; others stay plain files.
- Drop an image file onto the page, or use **Choose image…** in the inspector.
  PNG, JPEG, WebP and GIF are supported; images are cleaned of metadata and
  stored inside the garden (max 5 MB each).
- Copy, cut and paste elements with the usual shortcuts. Undo/redo keeps the
  last 100 steps.
- With nothing selected, the inspector edits the **page** (name, background,
  "when page opens" actions) and the **garden** (name, variables).

## Actions

Buttons, text, images and hotspots have **On click** actions; input fields
and lists have **On change** actions; pages have **When page opens** actions.

| Action | What it does |
|---|---|
| Go to page | Next, previous, back (last visited) or a specific page, with a transition (none, fade, slide) |
| Show / hide element | Show, hide or toggle an element on the current page |
| Set value | Set a variable, or an element's text, to the result of an expression |
| Open web link | Opens an http/https address in your browser — always after asking you |
| If … then … else | Runs one list of actions or another depending on an expression |

## Variables and expressions

Add variables in the Garden section of the inspector. Input fields and lists
can store their value in a variable. Show a variable in any text or button
label with `{{name}}`.

Expressions use numbers, text in quotes, `true`/`false`, variables,
`+ - * / %`, `== != < > <= >=`, `and or not`, and `concat()`, `length()`,
`number()`. Examples: `count + 1`, `concat("Hi ", name)`,
`number(age) >= 18 and agreed`. See docs/EXPRESSIONS.md for details.

## Playing

Press **▶ Play** (Cmd/Ctrl+R). Click through your garden as a reader
would. **Back** returns to the previously visited page; Esc stops.

## Files

Gardens are single `.threadgardenx` files (Cmd/Ctrl+S to save). Unsaved work is
autosaved for crash recovery every 30 seconds. Settings (Cmd/Ctrl+,) hold the theme, the button style (Native, Glossy gel or
Frosted glass), the control size (Compact 28 px, Roomy 34 px or Touch 44 px) and
the default layout. The window's size and position are remembered too. ThreadGardenX never connects to the internet.
