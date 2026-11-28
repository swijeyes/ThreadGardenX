# Smoke test (run on each packaged binary)

Use a fresh copy of `samples/` for each OS. Tick every box.

1. **Launch** — the app opens with the ThreadGardenX icon (Dock / taskbar /
   window), the title reads "Untitled — ThreadGardenX". (Unsigned: see
   RELEASING.md for the first-launch prompt.)
2. **Open sample** — File > Open… > `recipe-box.threadgardenx`. The title
   shows "recipe-box". The Lemon Tart page shows images and text.
3. **Double-click open** — quit, double-click `counter-tour.threadgardenx` in
   the file manager: the app starts with it. With the app running,
   double-click `tiny-quiz.threadgardenx`: it opens in the same window.
4. **Edit** — add a Button from the palette, drag it, resize it, double-click
   to rename it, nudge it with arrow keys, Edit > Undo and Redo, copy and paste
   it (Cmd/Ctrl+C, Cmd/Ctrl+V). The title shows a • while unsaved.
5. **Save** — File > Save As… to a new name. Quit and reopen the file: the
   button is still there. File > Open Recent… lists it.
6. **Discard prompt** — make a change, then File > New: a native "Discard
   changes?" dialog appears; Cancel keeps the change. Close the window: the
   same prompt appears.
7. **Layout** — View > Layout > Garden Map (Cmd/Ctrl+2): page list, editor and
   graph appear; arrows link Recipes → Lemon Tart. Drag a node; click an
   arrow to select its button. Back to Classic (Cmd/Ctrl+1). Relaunch: the
   last layout is remembered.
8. **Theme and buttons** — Settings (Cmd/Ctrl+,): switch Light, Dracula, Dracula
   Midnight, Dracula Dusk; Button style Native, Glossy gel, Frosted glass; Control
   size Compact, Roomy, Touch. Text stays readable in every combination.
   Relaunch: all choices are remembered.
8a. **Window** — resize and move the window, quit, relaunch: it reopens at the
   same size and place. Unplug the display it was on (or move it off-screen):
   it reopens centred.
9. **Play** — open `counter-tour`, press ▶ Play: Add one updates
   "Count is 1"; Next/Previous navigate with transitions; Page Three adds 10;
   Page Two's button shows/hides the secret; Esc stops.
10. **External link** — in `recipe-box`, play the About page and click the
    Wikipedia hotspot: a native dialog shows the full URL; Cancel does
    nothing; Open opens the default browser.
10a. **Video and audio** — Garden > Add Video or Audio…: add an MP4 or MOV and an
   MP3. Tick “Play when the page opens” on the video, add a button with
   “Play / pause media” for the sound. Play: the video plays, the button
   toggles the sound. Save, quit, reopen: both still play. Also try a WebM
   and an Ogg file (on macOS 12–13 these may show “can't be played on this
   computer”; that message is expected there).
11. **Hostile file** — open `fixtures/invalid/javascript-url.threadgardenx`:
    an error message appears and the current garden is unchanged.
12. **Recovery** — make a change, wait 30 s, force-quit the app (Activity
    Monitor / Task Manager / `kill -9`). Relaunch: "Recover unsaved work?"
    appears and Recover restores the change.
