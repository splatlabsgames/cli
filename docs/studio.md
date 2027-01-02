# Splat Studio: the plan so far

A plan, as of 2026-12-31. It says what was decided, what is only proposed, what was
tried, what is still open, and the order to build in.

**Steps 1 to 9 are built**, and were tried by hand on Linux. "What was built differently" says where the program isn't as written here.

It is written so that someone who was not in the design talks can build from it
without guessing. If you are that builder, read "Rules for the builder" first.

Three labels are used all through:

- **Decided:** Sean said so. Don't change it.
- **Proposed:** the plan's author chose it and Sean has not confirmed it. Build it as
  written. It is the first thing to change if Sean says otherwise, so keep it easy to
  change.
- **Tried:** run on Linux on 2026-12-31, with the result. Mac and Windows are untried.

## The aim

Splat Studio is a desktop editor for kids who write Splat Script games. A kid opens
it, makes a game, writes scripts, presses Run and plays. It works on Linux, Windows
and Mac, with no network and nothing else to install.

"Splat Studio" is a placeholder name. The display name is written in **one** place
(`apps/studio/backend/name.go`), and everything else reads it from there.

It lives in this repo, beside the `splat` command, and is a second program:
`splat-studio`. The `splat` command keeps its behavior.

## Rules for the builder

- **Work in this worktree** (`.claude/worktrees/splat-studio`, branch
  `worktree-splat-studio`). Don't commit, push or release unless Sean asks. Leave the
  work uncommitted for review.
- **Run `git status` first.** Another session may be editing the repo. Leave changes
  that aren't yours alone.
- **Build in the order of "Build order".** Each step ends with checks. Don't start the
  next step until they pass. Stop after the step Sean asked for.
- **If something in "Decided" or in the fixed technical choices doesn't work, stop and
  explain.** Don't switch to another framework, library or design to get past it.
- **Don't invent Splat Script syntax.** The CLI and Studio add no words to the
  language. A command-line flag such as `--json` is fine: it is not language syntax.
  Anything that needs a new word or rule is a change to the language, which is not
  yours to make here: stop and tell Sean.
- **Use standard programming terms** in code comments and in notes to Sean: mock,
  stub, fixture, syntax. What a kid reads on the screen stays plain and short (see
  "Words on the screen").
- **Before you start:** `corepack enable && pnpm install && pnpm build && pnpm check`
  must pass untouched. Note the size of `bin/splat`, to compare at the end.
- **Read first:** `CONTRIBUTING.md`, `screen.md` ("What is built"), `README.md`
  (games, testing), `shared/window/window.go`, `shared/run/run.go`,
  `shared/screen/screen.go`, `shared/test/report.go`, `shared/files/*.go`,
  `shared/cli/cli.go`, `packages/game-core/src/folder.ts`, `packages/game-core/src/messages.ts`, and the part
  of `packages/game-core/src/game.ts` around `showMenu`, `take` and `goOn`.

### Fixed technical choices

These came with the task. They are not open.

- The window is a web view through **Glaze** (`github.com/crgimenes/glaze` v0.0.89,
  already in `go.mod`). No Electron, Tauri, Wails or Monaco.
- **No cgo.** All six targets (`scripts/systems.mjs`) build from one Linux computer
  with `CGO_ENABLED=0`.
- A game runs in a **child process**, never inside Studio's own process.
- `apps/cli/cmd/splat` keeps its behavior. `TestNoNetwork` in `shared/cli` passes
  **unchanged**. `apps/studio/backend` may import `shared/cli`, but nothing that
  `apps/cli/cmd/splat` uses may import `apps/studio/backend`.
- The editor is **CodeMirror 6**. The layout and styling use
  **`@splatlabsgames/ui`** (Decided), which means **React 19**.

### Safety rules

These are requirements, not advice. Each has a test or a hand check in the build
order.

1. The page has a strict Content-Security-Policy and loads nothing from the network.
2. Script source and game output are untrusted. Show them as text, never as HTML, and
   never run them in the page. No `innerHTML`, no `dangerouslySetInnerHTML`, no
   `eval`, no `new Function`.
3. Go checks every path the page sends. Studio reads and writes only inside the open
   game's folder (and makes games only inside the games folder). Reject `..`,
   absolute paths, backslashes and links that lead outside.
4. Start the child with an argument list, never through a shell.
5. The page gets no general power from Go: every call is one named operation with
   checked arguments. There is no "run this command" or "read this path" call.

## What it looks like

**Decided**, all of this section unless marked.

It looks like the code-editor widget (`../code-editor`) without the pretend browser,
inside a normal desktop window.

[`studio-mockup.png`](studio-mockup.png) is the picture Sean agreed to, drawn for
Windows. It has one slip: the Terminal should run the full width under the editor,
behind the floating play window. Where the picture and this plan differ, the plan
wins.

```
┌ Cheese Cellar - Splat Studio ───────────────────────── native title bar ─ □ x ┐
│ [Open] [Save] [Import] [Export] [▶ Run] [■ Stop] [✓ Test] [Format] [About]     │
├──────────────┬────────────────────────────────────────────────────────────────┤
│ Files      ‹ │ [ game ] [ rat king • ]                              (tabs)    │
│ (Game|Files) │  1  my name = "the rat king"                                   │
│              │  2  my health = 8                                              │
│  Game        │  3                                                (editor)     │
│  Hero        │  4  when I am beaten                                           │
│ ▾ Levels     │  5    say "Squeak."                                            │
│   ▾ cellar   │ ═══════════════════════ drag to resize ═══════════════════════ │
│      The level│ Terminal                     [Clear] ║ Build          1 error │
│      lamp    │  Testing Cheese Cellar…               ║  levels/cellar/lamp.s… │
│      rat king│  rat king   passed  squeaks when beat…║  Close this when block │
│  [New]       │  2 tests: 2 passed                    ║  with its own end.     │
└──────────────┴────────────────────────────────────────────────────────────────┘
```

- **The native title bar** of each system, with the system's own buttons. Its title
  is the game's name, then " - ", then `studio.Name`; with no game open, the name
  alone.
- **No native menu bar** on Windows and Linux. A Mac always has one: it gets the
  smallest that works (see "Mac menu"). Everything a kid needs is inside the window.
- **The header inside the window** has no logo and no name. Its buttons are on the
  left, in this order: **Open, Save, Import, Export, Run, Stop, Test,
  Format, About**. The header is blue.
- **The Files panel** on the left. It can be put away, as in the code-editor widget.
- **The editor** with tabs above it. A tab with unsaved changes has a dot.
- **The Terminal panel** under the editor, split from it by a bar that can be dragged
  (like VS Code's panel). It is output only: it has no command line. It shows the
  output of Run and Test, what a game's scripts log, and errors.
- **The Build panel** on the right of the Terminal, with a bar between them that can be
  dragged. It shows what is wrong with the game as it is now, before anyone presses Run
  (see "The Build panel").
- **A game is played in a window of its own**, never in a panel of Studio:
  - A **text game** (no `window.splatscript`) is played in a floating **play
    window**: what the game says, then a "Type your answer" box with a Send button.
  - A **windowed game** (has `window.splatscript`) opens its own game window, as
    `splat run` does. It gets no play window. What its scripts `say`, and all
    errors, go to the Terminal. When it asks the player something, a small
    **answer window** titled "Type your answer" opens. It shows only the question
    (for a menu: the choices; after a wrong answer: the hint), an answer box and
    Send. It closes once the answer is taken. Closing it by hand doesn't end the
    game: a "Waiting for your answer" button in the Terminal's bar brings it back,
    and so does pressing Run.
- Long term, windowed games shouldn't use a bare `say`. They would show a scroll in
  the game's own window. That is language and `splat` work, not Studio's, and is not
  planned here.

## Games

**Decided**, unless marked.

- **One game is open at a time.** A game's root folder is the project. The word on
  the screen is always "game", never "project".
- **Games live in `Documents/Splat Studio`** (the display name, in the user's
  Documents folder). Each direct subfolder that is a game (`files.IsGame`) is listed.
  A name that starts with a dot is skipped, so the trash is never a game.
- **Open** shows a modal with the games found there, and two more buttons:
  **New game** and **Add a game**.
- **New game** asks for a name and makes a small game that runs (see "The starter
  game").
- **Add a game** lets the kid pick a game's folder anywhere on the computer, and
  **copies** it into the games folder. The original is not touched.
- **First start:** a screen with "New game" and "Open a game". After that, Studio
  reopens the game that was open last.
- **Studio keeps kids from saving scripts in the wrong place and from putting a game
  inside a game** (see "The Files panel").

**Proposed:**

- A game's name is its folder's name. Renaming or deleting a game from inside
  Studio is not in the first version.
- A folder of loose scripts that is not a game is not listed. Studio's first version
  only works on games. (`splat run hello.splatscript` still works in a terminal.)

### Where things are kept

**Proposed:**

| What                  | Where                                                |
| --------------------- | ---------------------------------------------------- |
| Games                 | `<Documents>/<Name>/<game>/`                         |
| Deleted files         | `<Documents>/<Name>/.trash/<UTC time>-<game>/<path>` |
| Settings              | `<os.UserConfigDir()>/<Name>/settings.json`          |
| Unsaved work per game | `<os.UserConfigDir()>/<Name>/recovery/<game>.json`   |

- `<Name>` is `studio.Name`.
- `<Documents>`:
  - Linux: `XDG_DOCUMENTS_DIR` from `~/.config/user-dirs.dirs` (a line like
    `XDG_DOCUMENTS_DIR="$HOME/Documents"`; expand `$HOME`), else `~/Documents`.
  - Windows: `windows.KnownFolderPath(windows.FOLDERID_Documents, 0)` from
    `golang.org/x/sys/windows` (already in `go.mod`), else `%USERPROFILE%\Documents`.
  - Mac: `~/Documents`. The system asks the user once to allow it.
- Two environment variables override the places, for tests and hand checks:
  `SPLAT_STUDIO_GAMES` (the games folder) and `SPLAT_STUDIO_CONFIG` (the settings
  folder). Tests must always set both, so a test never touches the real Documents.
- If the games folder can't be made, the window shows the path and why, and a
  "Try again" button. Nothing else works until it can.
- `settings.json`: `{"version":1,"lastGame":"Cheese Cellar","view":"game","filesShut":false,"terminalShare":0.3}`.
  An unreadable file is treated as absent, never as an error.
- Files in `.trash` older than 30 days are removed when Studio starts.

### The starter game

**Tried:** this game passes `splat check`, `splat format --check`, runs, and its test
passes, with `splat` 0.10.0.

`game.splatscript`

```splatscript
when the game starts
  say "Welcome to my game!"
  play the {start}
end
```

`hero.splatscript`

```splatscript
my health = 5
```

`levels/start/level.splatscript`

```splatscript
my name = "the start"

when any {Heroes} enters
  say "You are at the start. Change this line to begin your story."
end
```

`levels/start/sign.splatscript`

```splatscript
my name = "the sign"
my @reads = 0

when the {Hero} looks at me
  @reads = @reads + 1
  say "It says: make your own game!"
end

when testing "nobody has read the sign yet"
  test if @reads == 0
end
```

- Keep the four files in `apps/studio/backend/starter/` and embed them. The game's name
  is not written into them.
- A Go test copies the starter to a temporary folder and runs check, format-check
  and test on it through the packages `apps/cli/cmd/splat` uses, so a new version of the
  language can't silently break it.

### Names a kid types

**Proposed.** One rule for every name a kid types (a game, a level, a thing, a
family, a helper, a file, a folder):

- Trim it. 1 to 60 characters. Letters, digits, spaces, `-` and `_` only. It must
  also pass the rules `shared/files` already has for names (`allowed`: no leading
  dot, no Windows reserved names, and so on). Export that function as
  `files.Allowed` rather than copying it.
- It must not clash with a name that is there, ignoring case.
- A **game's** folder gets the name as typed: `Cheese Cellar`.
- A **script's** file gets the name in lower case with each space as a `-`:
  "Rat King" makes `rat-king.splatscript`. Scripts see it as `{rat king}`.
- In file view, a file's name is used as typed, and must end in `.splatscript`,
  `.json` or `.txt`. With no ending, `.splatscript` is added.
- When a name is refused, say why beside the box (the `Tree` and `TextBox`
  components have a place for it). Never refuse silently.

## The Files panel

**Decided**, unless marked.

A switch at the top of the panel picks **game view** or **file view**. It starts in
game view. The choice is remembered between starts, for the whole app.

### Game view

Shows the parts of the game, not folders. Only scripts, addons and the game's own
pictures are shown.

```
Game                     game.splatscript
Hero                     hero.splatscript
Window                   window.splatscript        (only if the game has one)
▾ Levels
  ▾ cellar
      The level          levels/cellar/level.splatscript
      lamp               levels/cellar/lamp.splatscript
      rat king           levels/cellar/rat-king.splatscript
  ▸ kitchen
▾ Families
    goblins              families/goblins.splatscript
▾ Helpers
    maths                maths.splatscript          (any other script)
▾ Addons
    my-hero              addons/my-hero.addon       (see "Addons")
▾ Images
    tree.png             images/tree.png            (see "Images")
```

- Clicking an addon shows it (see "An addon's view").
- Clicking an image says that a picture can't be opened, as in file view. It is put on
  a level in the level editor.

- One **New** button. It asks what to make, then for a name, and puts the file in the
  right place:
  - **Level** → `levels/<name>/level.splatscript`
  - **Thing** (asks which level) → `levels/<level>/<name>.splatscript`
  - **Family** → `families/<name>.splatscript`
  - **Helper script** → `<name>.splatscript` at the root
  - **Hero**, **Window** → only offered when the game has none
- Empty groups (Families, Helpers, Addons) are not shown.
- **Proposed:** game view has no Rename and no Delete. Those are in file view.

What each new script starts with (**Tried:** all pass `splat check` and
`splat format --check`; `<Name>` is what the kid typed):

| Made   | Starts with                                                                                                                             |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Level  | `my name = "<Name>"`, a blank line, `when any {Heroes} enters` / `  say "You are in <Name>."` / `end`                                   |
| Thing  | `my name = "<Name>"`, its cell in a game with a window, a blank line, `when the {Hero} looks at me` / `  say "You see <Name>."` / `end` |
| Family | an empty file                                                                                                                           |
| Helper | an empty file                                                                                                                           |
| Hero   | `my health = 5`                                                                                                                         |
| Window | `my title = "<game's name>"` / `my columns = 16` / `my rows = 12`                                                                       |

Each file ends with one newline. A new level is not joined to the others: the kid
writes `I lead to the {…}` or `play the {…}` themselves. In a game with a window, a new
thing has `my column` and `my row` under its name: the first empty cell of its level.

**How the tree is made (Tried).** Don't write the rules for what a file means a
second time. `packages/game-core/src/folder.ts` has them in `planFolder`, which "goes by their
names alone, so anything that can list a folder can use it". The page imports it:

```ts
import { planFolder } from "../../packages/game-core/src/folder";
const plan = planFolder({ scripts, folders });
// scripts: [{ name: "levels/cellar/rat-king", source: "" }, …]  (no ending, "/" between)
// folders: ["levels", "levels/cellar", …]
```

`plan.game`, `plan.hero`, `plan.window`, `plan.levels[].things`, `plan.families` and
`plan.libraries` give the tree. Each member's `id` is the name to show ("rat king"),
and its `file` is the path without the ending. Bundled alone it adds 25 KB.

### File view

Shows the real folders and files, for advanced users.

- Buttons: **New file**, **New folder**, **Rename**, **Delete**, as in the
  code-editor widget's explorer (`../code-editor/.../src/editor/explorer.tsx` is the
  model: copy its behavior, including "Sure? Delete" on the second press).
- **Listed:** folders; `.splatscript`, `.json` and `.txt` files, which open in the
  editor; `.addon` files, which open as in game view; pictures (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`), which are
  listed but don't open.
- **Not listed:** every other file, and every name that starts with a dot (so
  `.save`, `.git`).
- **Blocked:** making or renaming anything to `game.splatscript` (in any case)
  outside the game's root. The message: "A game can't be inside another game."
- **Warned, but allowed:** any other misplaced script. After every change to the
  files, run `planFolder` again and show `plan.problems` whose `path` is that file
  under the tree, in `splat`'s own words (`problem.message`). Don't write new
  messages for these.
- **Delete** moves the file or folder to Studio's trash (see "Where things are
  kept"). **Proposed.** Nothing in Studio empties or restores the trash yet: an adult
  can get a file back with the system's file manager.

### Right-click menu

**Decided:** a right-click on a `.splatscript` file in the Files panel, or on its
tab, shows a menu with **Test**. It tests only that script.

**Proposed:**

- The menu also opens with the keyboard's Menu key and Shift+F10. Both normally fire
  the page's `contextmenu` event: check that they do in each web view, and listen for
  the keys yourself where they don't.
- In file view the menu on a row also has Rename and Delete. An addon, a picture and
  the folder of an addon have **Export**, in both views: see "Export". Nowhere else has
  a menu.
- The page cancels the web view's own menu everywhere
  (`contextmenu` → `preventDefault()`), except inside the editor's text, where the
  system's Cut/Copy/Paste menu is useful.
- `@splatlabsgames/ui` 0.1.4 has no menu and no modal component, and its `Tree` and
  `Tabs` have no `onMenu`. For the first version Studio has its own small `Menu` and
  `Dialog` components in `apps/studio/page/src/`, styled with the library's variables. To find
  which row was clicked without changing the library: listen for `contextmenu` on
  the tree's container, take `event.target.closest('[role="treeitem"]')`, and use
  its index among the container's `[role="treeitem"]` elements. `Tree` draws its rows
  in order, so that index is the index in Studio's own list of the visible rows
  (which it can compute from `items` and `open`). Tabs the same way with
  `[role="tab"]`. Moving `Menu`, `Dialog` and `onMenu` into the library is a good
  follow-up, and is Sean's call.

## Addons

**Decided:** an addon that Splat Labs exported, a `.addon` file, gets in the open game
in two ways: the **Import** button, which opens the system's file dialog, and dropping
the file on a folder in the Files panel. The rest of this section is how it is built. A
game can show one from any of its folders: see "Pictures and addons anywhere in the game".

- The same button and the same drop take a picture: see "Images". The file dialog
  offers `.addon` files and pictures. What was picked or dropped is told apart by how
  its bytes begin, not by its name: a zip is an addon, and a PNG, a JPEG or a WebP is
  a picture. Anything else is refused, and the bar over the editor says so.
- It stays one file, `<name>.addon`, with the same bytes, by the same code as
  `splat import` (`shared/addon`). The name is the file's own, made safe. A bad one isn't imported, and the bar over the editor says why.
- The button puts it in `addons/`, and a drop in the folder it is dropped on: see
  "Dropping files". Several files are imported one after another. A drop anywhere else
  does nothing.
- When that folder has an addon of that name, a box asks: **Replace it**, **Keep both**
  (the new one is `my-hero-2.addon`) or **Cancel**. One that is replaced goes to the trash.
- Afterwards the Files panel opens if it was put away, the addon's row is picked, and a
  line over the panel's buttons says where it went.
- Import is off while no game is open.
- **On Linux the web view doesn't give a page the files that are dropped on it**, since
  the fix for CVE-2025-13947 (WebKitGTK 2.50.3). So Go reads them from GTK 4
  (`shared/window/drop_linux.go`), and the page asks for their names with
  `import.dropped`. With GTK 3 there is no such way, and the page says to press Import.

### Images

**Built.** A picture of the kid's own gets in the open game as an addon does: the
**Import** button, or a drop on a folder in the Files panel. It stays a picture, and is
never made into an addon.

- The button puts it in `images/`, which is made when it isn't there
  (`shared/files/image.go`). A drop puts it in the folder it is dropped on.
  A picture is a PNG, a JPEG or a WebP, of 4 MB at most. An SVG or a GIF is refused.
- Its name is made safe: small letters, digits and `-`. Its ending is what its bytes
  say, so a JPEG called `cat.png` is kept as `cat.jpg`.
- When that folder has a picture of that name, the same box asks: **Replace it**, **Keep
  both** (the new one is `tree-2.png`) or **Cancel**. One that is replaced goes to the
  trash.
- Game view shows the game's pictures in a group, **Images**, whatever folder they are in.
  Two of the same name have their folder in front. A picture can't be opened yet.
- `splat import` takes no picture: on the command line a file is copied into the game.
- They are put on a level in the level editor's **Images** part.

### Export

**Decided:** a right-click on a picture, an `.addon` file or the folder of an addon has
**Export**. A picture and an `.addon` are only copied. A folder is packed into an
`.addon` file.

The rest is how it is **built** (`shared/files/export.go`, `apps/studio/backend/export.go`):

- It opens the system's dialog for saving, with the file's name in it. That dialog asks
  before a file is replaced. An ending that was left out is added, and then nothing is
  replaced.
- The folder of an addon is any folder with an `addon.json` right in it. They only show in
  file view, and a game doesn't draw them, so this is also how an older game's addon
  folder becomes a file that can be imported.
- What is typed in the folder and not saved is saved first. The addon is checked as one
  that is imported, before the dialog opens. Only the files that it names go in.
- When its `addon.json` lists sizes and hashes, those of files that were changed since are
  put right in what is exported. The folder in the game stays as it is.
- The file is a zip as Splat Labs makes it: one folder, `addon.json` first, nothing
  squeezed.
- There is no Export on a tab, and `splat export` is for a whole game (below), not for
  an addon.

### Export of the game

**Decided:** the header has an **Export** button, after Import. It makes one file of the
game that is open, whose name ends with `.game`, to play the game online. It is the twin
of the Export above and takes its shape: the same dialog for saving, the same notice.

The rest is how it is **built** (`shared/export`, `shared/files/gamefile.go`,
`apps/studio/backend/export.go`):

- It is `splat export`, in the same process: the same check, the same file, byte for
  byte. The README says what goes in the file and what stays behind.
- What is typed and not saved is saved first.
- The game is checked before the dialog opens. With an error, no dialog opens: the
  Terminal shows `Exporting cheese-cellar…`, the problems as Run shows them, and
  `cheese-cellar has an error, so no file was made of it.` So it is when a file in the
  game can't be used, like a picture that isn't one.
- The dialog has the game's name in it, with `.game`. It asks before a file is replaced,
  and adds an ending that was left out.
- Then the Files panel opens, if it was put away, and says over its buttons:
  `Saved cheese-cellar.game. Import it in your Lab on splatlabs.games to play it online.`
  and after it what stayed behind: `Left out: notes.docx.`
- Export is off while no game is open, and while a game runs or is tested: its tip says
  `Press Stop first.`

### An addon's view

**Built.** Clicking an addon in game view shows it: its name and kind, its pictures
playing on a canvas, a Play button for each sound, and its scripts as text. It is
`AddonViewer` of [`@splatlabsgames/addons-viewer`](https://github.com/splatlabsgames/addons-viewer),
in `apps/studio/page/src/addon-view.tsx`. Nothing in it changes the addon.

- What is open is the `.addon` file, in a tab called `my-hero.addon`. It can only be
  looked at, so it has no Design and Code buttons. Both views open it the same way.
- `files.read` gives the addon's `addon.json` for it. A file in an addon has a path, as
  if the addon were a folder: `addons/my-hero.addon/walk.png`. Only Go knows that it is
  a zip.
- A file that is wrong, or that only says where an addon is, shows the viewer's own
  note of that.
- **Pictures** come from `app://studio/game/<path>`, as the level editor's do. The
  address ends in a mark made from the words of `addon.json`, which names each file
  with what is in it. So an addon that replaced another shows its own pictures.
- **Sounds** can't come from there: a web view doesn't play what a scheme's handler
  gives, which has no headers and no ranges. So the page asks for each sound with
  `files.sound` when the addon is shown, and plays it from a `data:` address. The
  policy has `media-src data:` for that, and nothing else for sounds.
- `Game.Sound` gives only a file in an addon, a `.wav` or an `.ogg` that begins as one,
  at most 4 MB (the most a file of an addon can be), and no links.
- **Scripts** are read with `files.read`.
- Tried on Linux: every example addon of `addon-format`, a sound and music playing, and
  a file with a mistake, when an addon was still a folder. As one file: a character
  and its picture, and a file that can't be opened. A Mac before macOS 15.4 may not play
  an `.ogg`.

## Save, and unsaved work

**Proposed**, all of it. This is the largest choice Sean hasn't confirmed.

- **Save** (the button, Ctrl+S, Cmd+S on a Mac) saves the open tab. The dot goes.
- **Run and Test save every unsaved file first.** A game reads all its scripts, so
  running with some unsaved would run something the kid isn't looking at.
- **Studio never asks "Save changes?"** Unsaved text is kept by Go as the kid types
  (250 ms after the last key, and when the window loses focus), in the game's
  recovery file. Closing the window, quitting, a crash, or opening another game
  loses nothing: the next time the game is open, its tabs come back, with the
  unsaved ones still unsaved and still with their dot.
  - Why: Glaze can't stop a window from closing. `OnClose` runs after the window is
    gone. Asking first would need a hook into each system's own window (GTK
    `close-request`, a Win32 subclass for `WM_CLOSE`, an AppKit `windowShouldClose:`),
    and two of those three can't be tried on this computer. Keeping the work is
    safer than asking, and is what editors call hot exit.
  - Known limit: up to 250 ms of typing right before a hard kill can be lost.
- **A file changed outside Studio.** When the window gets focus, the page lists the
  files again. An open tab with no unsaved changes is read again. For a tab with
  unsaved changes, saving it finds that the disk has changed (see `version` in the
  bridge) and shows a bar: "This file was changed outside Splat Studio." with
  **Keep mine** and **Load the other one**.
- Recovery file: `{"version":1,"tabs":["game.splatscript",…],"open":"game.splatscript","unsaved":{"<path>":"<text>"}}`.
  At most 5 MB. Written whole to a temporary file, then renamed.

## Run, Stop and Test

**Decided:**

- **Run** plays the open game from its start.
- **Stop** ends it. The player's place is not kept: the next Run starts fresh.
- **Test** tests the whole game and shows the results in the Terminal, with the
  results of the script in the open tab first.
- **Test in the right-click menu** tests only that script.
- **Format** runs the whole game through `splat format`.
- **About** gives the name, the version, and the licenses of Studio and of the
  software inside it.

**Proposed:**

- Run and Test are off while a game or a test is going. Stop is on only then.
  Keys: F5 runs, Shift+F5 stops.
- The Terminal is cleared when a Run or a Test starts.
- Run passes `--debug`, so what scripts `log` shows in the Terminal. In a windowed
  game that also draws the edges of the cells, which `--debug` does today. Whether
  those should be two options is open (see "Still open").
- Files a game wrote (in `.save`) stay between runs. A "start over" that removes
  them is not in the first version.
- In a text game, what the game says goes to the play window only. The Terminal
  gets a "Playing Cheese Cellar…" line, logs, errors, and how it ended.
- Closing the play window of a text game stops the game. Closing the answer window
  of a windowed game doesn't (**Decided**). Closing a windowed game's own window
  ends the game, as it does today.
- When a text game is over, its play window stays, shows how it ended, and has a
  **Play again** button. The next Run uses the same window.
- A failed test line in the Terminal can be clicked: it opens the file at that line.
  So can a problem (`file:line`), in the Terminal and in Build. A problem with no line,
  like one in a `level.json`, opens its file as a click in the Files panel does. Every
  script, text file and addon of the game can be opened that way.

### The Build panel

**Decided** (2027-01-01): what is wrong with a game shows as soon as it happens, in a
panel of its own on the right of the Terminal, with a bar between the two. Studio keeps
checking the game by itself, behind the scenes.

**Proposed:**

- Its name, "Build". It has 40% of the width until the bar is moved (`buildShare`).
- It is what `splat check` finds. Nothing is run, and nothing is saved for it: what is
  typed and not saved takes the place of what is on the disk (`Script.Instead`).
- A check begins when a game is opened, and 0.4 seconds after the last change: something
  typed, a map or a form, or files that may have changed (they were listed again, as after
  an import, or when the window is used again). One goes on at a time. `build.ts` sees to
  that.
- The last problems stay while the next check goes on. The bar says "Checking…" then, and
  always how many there are: "2 errors, 1 warning", or nothing. Errors come first.
- **Decided:** with no errors the panel shows a green check mark, "No errors found" and a
  random friendly emoji. Proposed: it is another emoji each time the last error is gone,
  and not after each check. Warnings are still listed, under that line.
- The check is in Studio's own process, as the check of an imported addon is. It only reads
  scripts, with the engine's limits on memory and time. A game still runs in a child.
- The Terminal doesn't change: Run still lists the errors that stop it there.
- No marks on tabs or in the Files panel, and none in the editor.

### How a run works

```
Studio process (splat-studio)                Child process (the same program)
  main window  ── page ⇄ Go ──┐              splat-studio --splat-child run --json --debug .
  play/answer window ─────────┤   stdin  →   answers, one line each; closing it stops the game
                              └── stdout ←   JSON lines (see "splat run --json")
                                  stderr ←   only a crash; shown as an error
                                             └─ a windowed game opens its own window here
```

- The child is Studio's own executable (`os.Executable()`), started with
  `exec.Command(path, args...)`: an argument list, never a shell. Its working
  directory is the game's folder. The first argument, `--splat-child`, makes
  `main` hand the rest to `cli.Main` and exit with its code. That is all child mode
  does.
- **Stop** closes the child's stdin. `splat run --json` treats that as the player
  stopping, so a windowed game's `when I close` rule still runs. If the child hasn't
  exited after 5 seconds, kill it. (A `when I close` rule may take 3.)
- If Studio dies, the pipe closes, and the child stops the same way. No game is left
  running on any system, and no system-specific code is needed for it.
- **Test** runs `test --json --debug .` (the whole game) or
  `test --json --debug <path>` (one script; `files.Tests` finds the game around it)
  in the game's folder. A test reads no stdin. Stop kills it. In child mode for
  `test`, a goroutine reads the real stdin to its end and then exits the process
  with 130, so a test doesn't outlive Studio either.
- **Format** saves everything, runs `format .` in the game's folder, and then reads the
  open files again. `splat format` has no `--json`: each line it writes is shown in the
  Terminal, and each of its errors too. What is typed while it goes on stays, and isn't
  formatted. Undo in the editor undoes the formatting of that file.
- One child at a time. Opening another game, and closing the main window, stop it
  first.
- Go reads the child's stdout by line (allow lines up to 1 MB), and sends the page
  what came in batches, at most every 50 ms. If lines come faster than the page
  takes them, Go keeps the newest 5,000 and adds one entry saying how many were left
  out. The Terminal keeps its newest 5,000 entries. A game that prints forever must
  not freeze the page or grow Studio's memory without end.
- On Windows build with `-H windowsgui` (see "Traps"): the child is then a GUI
  program too, and its pipes still work when they are given explicitly, as
  `exec.Cmd` does.

### `splat run --json`

**Proposed.** New in `splat`, for editors, like `splat test --json`. The rule in
`CONTRIBUTING.md` holds for it from its first release: add to it, and take nothing
away.

`splat run --json [options] [path]` writes one JSON object per line on stdout, each
as soon as it is known, and nothing else on stdout or stderr.

```jsonc
{"is":"start","game":true,"window":false}
{"is":"line","kind":"out","text":"The kitchen. It smells of soup."}
{"is":"line","kind":"out","text":"You feel weak.","parts":[{"text":"You feel weak.","color":"red"}]}
{"is":"line","kind":"note","text":"cook: bread sold"}
{"is":"line","kind":"cry","text":"…"}
{"is":"clear"}
{"is":"ask","prompt":"> ","lines":[{"text":"1. Talk to the cook"},{"text":"q. Stop playing"}]}
{"is":"ask","prompt":"> ","lines":[…],"wrong":"Type a number from 1 to 2."}
{"is":"problem","file":"levels/start/sign.splatscript","line":8,"column":3,"endColumn":32,"severity":"error","code":"check.not-understood","message":"…","suggestion":"…"}
{"is":"error","message":"There is no folder called \"nope\"."}
{"is":"end","code":0,"words":"The cheese is safe.","ended":true}
{"is":"end","code":0,"stopped":true}
```

- `start`: once, when the scripts could be read. `game`: a game's folder, not one
  script. `window`: the game has a window, which this command has opened.
- `line`: `kind` is `out`, `note` or `cry`, as in `packages/game-core/src/messages.ts`. `parts` is
  there only when some of the line has a color. Colors are the names scripts use:
  `red`, `yellow`, `green`, `blue`, `purple`, `cyan`, `gray`, `rainbow`. `text` has
  been through `screen.Clean`.
- `clear`: the script cleared the screen. A `cursor` line is never written.
- `ask`: the script waits for a line on stdin. `lines` are the lines of what is
  asked: a question's own lines, or a menu's (its stats line if any, its choices,
  and "q. Stop playing"). They were also written as `line` objects before it, as a
  terminal shows them. `wrong` is there when the answer before was refused, with why.
  `choices` is there when the answer is one of a list (a menu, or a question with
  answers): each choice's `text` and `parts`, and the `answer` to send for it, like
  `{"text":"Talk to the cook","answer":"1"}`. The play window shows each as a button.
- `problem`: something wrong in a script or the folder. The same fields as
  `jsonProblem` in `shared/test/report.go`: reuse that code, don't copy it.
- `error`: why the command can't go on (what `screen.Error` writes without `--json`).
- `end`: always the last line. `code` is the exit code. `words` is what the game or
  script ended with, if anything. `ended`: the game was won, lost or played out.
  `stopped`: it was still going when it was stopped, from outside or by the player
  (who typed `q`, or closed the game's window).

How a `--json` run differs from a plain one:

- **Stdin is plain lines**, one answer each, UTF-8. It is read all the time, not only
  when asked. A line that comes when nothing is asked waits for the next question.
- **The end of stdin stops the game**, as Ctrl+C does: a window is closed, its
  `when I close` rule runs, then `end` with `stopped`. The exit code is 0. Lines that
  came before the end are used first, so a list of answers can be piped in.
- **It never keeps the player's place.** Like a run with `--level`, it doesn't read,
  write or remove the game kept in `.save`. So it never asks "Go on from there?".
- `--new` with `--json` is refused for now ("--new can't be used with --json."),
  because `--new` asks before it removes files.
- `--seed`, `--debug`, `--level`, `--disable` and `--no-window` work as ever.
- The exit code is as without `--json`.

What changes, and where:

- `packages/game-core/src/messages.ts` and `shared/engine/messages.go` (together, as always):
  `Going.ask` becomes `{ prompt: string; lines: Line[]; wrong?: string }`.
- `packages/game-core/src/game.ts`: `showMenu` remembers the lines it pushed; a question has
  `hand.question.lines`; `take` remembers the `why` it pushed. `goOn` puts them in
  `ask`. The lines are still pushed to `lines` exactly as today, so a terminal shows
  what it always did. `KEPT` doesn't change: nothing kept changes shape.
- `shared/cli/cli.go`: `--json` is allowed for `run`; the help text; the error
  texts that say what `--json` is for.
- `shared/run`: `Options.JSON`. A new `shared/run/report.go` with the line types
  and a `tell`, as in `shared/test/report.go`. With `JSON`, everything the player
  would write through the screen (`Say`, `SayParts`, `Cry`, `Note`, `Clear`,
  `Problem`, `Error`, the ending) is told as an object instead, the prompt is never
  written and what is typed is never echoed, and `keeps()` is false. Stdin is read
  by one goroutine into a channel, whose end cancels the run as `p.stop` does. Use
  the loop's non-blocking way of waiting for an answer (the one a windowed game
  uses today), so the end of stdin is noticed whether or not something is asked.
- Tests: host tests for `ask.lines` and `ask.wrong` (a menu, a question, a wrong
  answer); Go tests through `cli.Main` with a pipe for stdin: a whole transcript of
  `examples/cheese-cellar`, a game that can't be read (`problem` then `end`), stdin
  closed while asked and while not asked, no `.save` written or read. Use
  `--no-window` for a game with a window.
- `README.md` (a section beside the one for `test --json`) and `CHANGELOG.md` under
  `## Unreleased`.

## How it is put together

```
apps/studio/cmd/splat-studio/main.go      main: lock the thread, then child mode or the app
apps/studio/backend/              everything Studio does that isn't a window or a file rule
  name.go                     const Name = "Splat Studio"; const ID = "splat-studio"
  places.go                   games folder, settings folder, per system
  settings.go                 settings.json
  games.go                    list, new, add (copy), open
  starter/                    the starter game's four files (embedded)
  session.go                  the open game, its recovery file
  runner.go                   start, feed, stop the child; batches of lines
  child.go                    child mode: hand the arguments to cli.Main
  calls.go                    the bridge: one function per call, arguments checked
  page.go                     serves apps/studio/backend/web (embedded, generated)
  web/                        generated by `pnpm build:studio`; git-ignored
shared/files/studio.go      a game's folder for an editor: list, read, write, …
shared/window/app.go        a window for a program's own page (see below)
shared/window/app_*.go      what differs by system (the Mac menu)
apps/studio/page/             the page's source (TypeScript, React)
  index.html  play.html       the two pages; copied into web/ by the build
  src/main.tsx  src/play.tsx  the two entry points
  src/backend.ts              the typed calls and events; the only file that knows the bridge
  src/…                       see "The page"
  test/*.test.ts              tests of the logic, run with node --test
scripts/build-studio.mjs      bundles apps/studio/page/ into apps/studio/backend/web/
scripts/build-studio-release.mjs   the six builds
```

Rules that keep the rest of the repo as it is:

- **`shared/window` stays the only package that imports Glaze.** Studio's windows
  are a second kind of window there. Its own files must still not import
  `net/http`, `crypto/tls` or `os/exec` (`TestNoNetwork` checks that).
- **`shared/files` stays the only package that opens a game's files.** Studio's
  file operations are added there, in `studio.go`, on top of `os.Root` like the
  rest. `CONTRIBUTING.md` says today that a script's own file is changed by `format`
  alone: that sentence changes to say that Studio's saves are the second way.
- **`apps/studio/backend` may use `os/exec`** (it starts the child). That is why nothing
  `apps/cli/cmd/splat` uses may import it. Add a test in `apps/studio/backend` that lists the
  dependencies of `apps/cli/cmd/splat` (as `TestNoNetwork` does) and fails if
  `apps/studio/backend` is among them.
- **`apps/studio/cmd/splat-studio/main.go`** is tiny: `runtime.LockOSThread()` in `init`, as
  `apps/cli/cmd/splat` has it (a window belongs to the thread the program started on, and the
  child may open a game's window). Then:

  ```go
  func main() {
  	if len(os.Args) > 1 && os.Args[1] == "--splat-child" {
  		os.Exit(studio.Child(os.Args[2:]))
  	}
  	os.Exit(studio.Run())
  }
  ```

  Ignore any other argument (a Mac may pass one of its own when it starts a program).

### Windows: `shared/window/app.go`

**Tried on Linux:** one process can have two Glaze web views, both with the same
scheme handler, each with its own bound functions. Destroying the second leaves the
first running. A bound function may open the second window by calling `Dispatch`.

A suggested shape (the names are yours to improve; the limits are not):

```go
// App is a program's own windows: pages that the program serves itself.
type App struct{ … }

// Page is one window of it.
type Page struct {
    Title               string
    Width, Height       int
    MinWidth, MinHeight int
    URL                 string // "app://studio/index.html"
    // Call answers the page's calls: bound once, as window.studioCall(name, json).
    Call func(name string, payload json.RawMessage) (any, error)
    // Closed runs once the person has closed the window.
    Closed func()
}

func NewApp(class string, serve func(path string) (body []byte, mime string, ok bool)) (*App, error)
func (a *App) Open(page Page) (*View, error) // from any goroutine
func (a *App) Run()                          // the first goroutine; returns when the first window is gone
func (a *App) Quit()
func (a *App) ChooseFolder(title string) (path string, ok bool) // never on the UI thread

func (v *View) Send(events any) // Eval("studioEvents(<json>)"), from any goroutine
func (v *View) Raise()
func (v *View) Close()
```

- Every web view of the app is made with the **same** `SchemeHandlers` map (one
  scheme, `app`). Windows needs that: all windows of a process that register schemes
  must register the same set.
- Options to pass: `Ephemeral: true` (Studio keeps nothing in the web view; Go keeps
  the settings), `HideUntilLoaded: true`, `Debug` only when the environment variable
  `SPLAT_STUDIO_DEBUG=1` is set (it turns on the web inspector).
- A web view must be created on the UI thread: after `Run` has started, do it inside
  `Dispatch`. Bound functions run on other goroutines, so they may block (a folder
  dialog), but must use `Dispatch` to touch a window.
- `SchemeResponse` has **no headers**, so the Content-Security-Policy is a `<meta>`
  tag in each page.
- `Send` marshals with `encoding/json` (which escapes `<`, `>` and `&`) and passes
  the result as the argument of a function call. Never build JavaScript by joining
  strings with anything from a script, a file or a game.
- When the main window's `OnClose` runs: stop the child, close every other window of
  the app, then end the loop. Glaze's `Run` returns differently by system ("for the
  last window only on Windows, and for the window it was called on only on Linux"),
  so don't rely on it: always close the others and call `Terminate` yourself.
- `NewApp` fails where there is no display or no web view: show `window.Why(err)` on
  stderr and exit 1, as a game's window does.

**Mac menu (Proposed).** Without an Edit menu, Cmd+C, Cmd+V, Cmd+X and Cmd+Z don't
reach a web view on a Mac. Glaze's `menu` package (which depends only on purego)
makes one. In `app_darwin.go`, set: the application menu with **Quit** (Cmd+Q), and
**Edit** with Undo, Redo, Cut, Copy, Paste and Select All, each with its `Selector`
(`undo:`, `redo:`, `cut:`, `copy:`, `paste:`, `selectAll:`). Nothing else. On
Windows and Linux call nothing: there is no menu bar.

**If two windows don't work on some system:** that is a "stop and explain". The
fallback to offer Sean is a play area docked inside the main window. Don't build it
unasked.

### The page's address and its policy

**Tried on Linux**, exactly this:

- Pages are served from `app://studio/`. WebKit treats it as a secure context, with
  the origin `app://studio`.
- `page.go` serves only the files that were embedded, by exact name, with these
  types: `.html` `text/html; charset=utf-8`, `.js` `text/javascript; charset=utf-8`,
  `.css` `text/css; charset=utf-8`, `.woff2` `font/woff2`. Anything else is "not
  found" (return nil). Strip a `?…` or `#…` before looking the name up.
- `app://studio/game/<path>` is a picture of the open game, and nothing else of it
  (see "The window editor"). A sound of an addon is given by a call, `files.sound`.
- Each HTML page has, before anything else in its `<head>`:

  ```html
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; script-src app:; style-src app: 'nonce-{{nonce}}'; font-src app:; img-src app: data:; base-uri 'none'; form-action 'none'"
  />
  <meta name="nonce" content="{{nonce}}" />
  ```

  Go replaces `{{nonce}}` with 16 random bytes in base64, new each start, and
  `{{name}}` in `<title>` with `studio.Name`.

- The nonce is only for CodeMirror, which adds one `<style>` element. Give it the
  nonce with `EditorView.cspNonce.of(nonce)`. With that, the test page had no
  blocked styles.
- `img-src data:` is needed by the library's header, whose star pattern is a data
  URL in its CSS.
- The main page, `index.html`, also has `media-src data:` after `img-src`, for an
  addon's sounds (see "An addon's view"). The play window's page doesn't.
- What the policy blocked in the test, as it must: an inline `<script>` added by the
  page, an image from `http://127.0.0.1`, and a `fetch` to `http://127.0.0.1`.
- **FontAwesome trap:** `@fortawesome/fontawesome-svg-core` adds its CSS with a
  `<style>` element by itself, which the policy blocks, and then icons are the wrong
  size. Before the first render: `config.autoAddCss = false`, and import
  `@fortawesome/fontawesome-svg-core/styles.css` into the bundle.
- The page also: cancels `dragover` and `drop` on the window (a dropped file must
  not make the web view leave the page; only the Files panel takes one); ignores
  F5/Ctrl+R/Cmd+R as "reload" (F5 is Run); and must come back whole if it is reloaded anyway, because it asks Go for
  everything at start (`boot`) and keeps no state of its own that Go doesn't have.

### The bridge between the page and Go

**Proposed.** One bound function per window, so the whole surface is in one file on
each side.

Page → Go: `window.studioCall(name, payloadJSON)` returns a promise of
`{"ok":true,"value":…}` or `{"ok":false,"why":"…"}`. `why` is a sentence a kid can
read. `apps/studio/page/src/backend.ts` wraps it in typed functions, and is the only file that
names `studioCall` (an ESLint rule can enforce that).

Go → page: `studioEvents(batch)`, a function the page defines.

Calls of the main window:

| Call             | Payload                                 | Value                                                                                                               |
| ---------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `boot`           |                                         | `{name, version, system, gamesFolder, settings, problem?, game?, epoch, events}`                                    |
| `events.got`     |                                         | the page has shown the last batch                                                                                   |
| `games.list`     |                                         | `[{name, hasWindow, changed}]`, newest change first                                                                 |
| `games.new`      | `{name}`                                | the game, opened                                                                                                    |
| `games.open`     | `{name}`                                | the game, opened: `{name, entries, more, recovery?}`                                                                |
| `games.add`      |                                         | the game, opened, or `{cancelled:true}`. Go shows the folder dialog.                                                |
| `import.choose`  |                                         | what was imported, `{kind, taken, free, name}` or `{cancelled:true}`. Go shows the file dialog.                     |
| `import.drop`    | `{game, folder, name, data}`            | the same, for a file dropped on `folder`, `""` for the game's own; `data` is base64                                 |
| `import.dropped` |                                         | the names of the files just dropped, when the page doesn't get them (Linux)                                         |
| `import.take`    | `{game, folder, at}`                    | as `import.drop`, for one of those, by its place in the list                                                        |
| `import.settle`  | `{how}`: `replace`, `both`, `cancel`    | the same, for the addon or the picture that waits because its name was `taken`                                      |
| `export.choose`  | `{path}`                                | where it went, `{name, folder}`, or `{cancelled:true}`. Go shows the dialog for saving.                             |
| `export.game`    | `{name}`                                | where it went, `{name, folder, leftOut?}`, or `{cancelled:true}`, or `{problems}` and no file, when it has an error |
| `files.list`     |                                         | `{entries:[{path, kind}], more}`; `kind`: `folder`, `script`, `text`, `picture`, `addon`; `more`: the list was cut  |
| `files.read`     | `{path}`                                | `{text, version}`; for an addon, its `addon.json`                                                                   |
| `files.sound`    | `{path}`                                | `{kind, data}`: a sound of an addon, `audio/wav` or `audio/ogg`; `data` is base64                                   |
| `files.write`    | `{path, text, version?}`                | `{version}`, or `ok:false` with `"conflict":true`                                                                   |
| `files.create`   | `{path, text}`                          | `{version}`; fails if it is there                                                                                   |
| `files.mkdir`    | `{path}`                                |                                                                                                                     |
| `files.rename`   | `{from, to}`                            |                                                                                                                     |
| `files.delete`   | `{path}`                                | (to the trash)                                                                                                      |
| `session.keep`   | `{game, tabs, open, unsaved, versions}` |                                                                                                                     |
| `check.game`     | `{game, unsaved}`                       | `{problems, error?}`: each as `splat run --json` has it, with its file as a path in the game                        |
| `settings.set`   | any of the settings                     |                                                                                                                     |
| `run.start`      |                                         |                                                                                                                     |
| `test.start`     | `{path?}`                               |                                                                                                                     |
| `run.stop`       |                                         |                                                                                                                     |
| `run.showAnswer` |                                         | brings the answer window back                                                                                       |

Calls of the play window (text game) and the answer window: `play.boot` →
`{mode:"text"|"answer", title, epoch, events}`; `events.got`; `play.answer {text}`;
`play.again` (text mode only).

`boot` and `play.boot` give the page every event since the last run began, so a page
that is loaded late, or again, comes back whole. A batch is `{epoch, events}`. Each
boot has a new epoch: the page drops a batch of any other, and holds what comes before
its boot has answered. It says `events.got` after each batch, and Go sends no more until
then, or until two seconds are over.

Events: `{is:"run", what:"run"|"test", state:"going"|"asking"|"over", windowed, title?, path?, code?, stopped?}`;
every object of `run --json` and `test --json` as it is; and `{is:"left-out", count}`
when lines were dropped. The play window gets a text game's lines, asks and
end, and `{is:"answer", text}` for each answer. The answer window gets only the ask.

Rules for every call in `calls.go`:

- No game open → every `files.*`, `import.*`, `session.*`, `run.*` and `test.*` call
  fails, but `import.dropped`.
- What was imported is `{kind, file, name, warnings?}`; `kind`: `addon`, `picture`.
- A `path` may go into an addon, for `files.read`, `files.sound` and a picture.
- A `path` is relative to the open game, with `/` between parts. It never names
  another game. Go never takes a folder path from the page: a game is named by its
  name, and the folder for "Add a game" comes from Go's own dialog. So does an addon's
  file, and the page gets no more than the names of files that were dropped.
- `version` is the SHA-256 of the file's bytes on disk, in hex. `files.write` with a
  `version` that isn't the disk's fails with `conflict`. Without one it overwrites.
- Unknown call names and payloads that don't parse fail. Don't panic on any input.

### File rules: `shared/files/studio.go`

All of these are tested in Go without a window.

- A game's folder is opened with `os.OpenRoot`, as the package already does. Every
  operation goes through that root, which refuses a link that leads outside.
- A path from the page is refused when it: is empty; starts with `/`; has a `\`, a
  drive letter or a `:`; has an empty part, `.` or `..`; has more than 8 parts; or
  has a part that `allowed` refuses. A link (`Lstat` says symlink) is refused even
  when it leads somewhere inside, as `find` does today.
- **List:** at most 2,000 entries, 8 folders deep, sorted by path. Names starting
  with a dot are skipped, and so is every file whose ending isn't listed in "File
  view".
- **Read:** a `script` or `text` file only, at most 1 MB, valid UTF-8 (else:
  "This file can't be opened here."). A file with `\r\n` line ends is given to the
  page with `\n`, and written back with `\r\n`: remember which per file, as
  `Source` and `Rewrite` do. Reuse their code. An `.addon` gives its `addon.json`, and a
  path into one gives a script or text there. Neither can be written.
- **Write:** to a temporary file in the same folder, then rename, keeping the file's
  mode. Only `script` and `text` files. At most 1 MB.
- **Create, mkdir, rename:** the name rules of "Names a kid types"; never over
  something that is there (ignoring case); the `game.splatscript` rule of "File
  view". Rename works on files and folders, inside the game only.
- **Delete:** `os.Rename` into the trash folder, which is in the same Documents
  folder and so on the same disk. Make the trash's folders as needed.
- **Add a game (copy):** the picked folder must be a game (`files.IsGame`), must not
  be inside the games folder, and must not contain it. Copy folders and regular
  files only: skip links and names starting with a dot. Refuse above 2,000 files or
  200 MB, before copying anything. If the name is taken, add " 2", " 3", and so on.
  Copy into a temporary folder in the games folder, then rename it into place, so a
  failed copy leaves no half game.

## The page

React 19 and `@splatlabsgames/ui` 0.1.4, bundled by esbuild. No router, no state
library: one reducer for the workspace is enough.

### Using the library

**Tried:** `Button`, `Tree`, `Tabs`, the header's classes and FontAwesome icons all
draw correctly from `app://` under the policy above.

- `WidgetFrame` is a widget for a web page (it has a title, a logo and Expand). Don't
  use it. Studio's shell is its own grid, and its header is a
  `<header className="splat-frame-header">` with `border-radius: 0`, holding a
  `<div className="splat-frame-tools">` of `<button className="splat-button">`s
  (what `FrameButton` draws).
- Use from the library: `Tree` (both views), `Tabs` (its `dot` is the words a screen
  reader says, such as "not saved yet"), `Button`, `Switch` (game view / file view),
  `TextBox`, `PickList`, `Says`, `Note`, and the `splat-drawer` classes for the Files
  panel, as `explorer.tsx` in the code-editor repo uses them.
- Copy from the code-editor repo (it isn't published as parts): the `Handle`
  component in `src/editor/split.tsx` for the bar between the editor and the
  Terminal, and the CodeMirror setup in `src/editor/code-box.tsx`. Keep its
  behavior: line numbers, history, two-space indent, bracket matching, active line,
  line wrapping, one `EditorState` per open file kept in a `Map` with its scroll
  place, and "Escape, then Tab" to leave the editor with the keyboard.
- The library takes its font from `--splat-font`. Bundle Nunito: copy
  `../splatscript.com/assets/fonts/nunito-latin.woff2` (39 KB) into `apps/studio/page/`, with
  the `@font-face` rule that site's CSS has (`font-weight: 200 1000`), and set
  `:root { --splat-font: "Nunito", sans-serif; }`. Nunito is under the SIL Open Font
  License: add its text to `licenses/`. The editor and the Terminal use the
  system's monospace font:
  `ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace`.
- Use the library's `--splat-*` color variables for everything Studio draws itself.
  The look is `standard`. No dark mode in the first version.

### Files of the page

**Proposed**, a split that keeps the logic testable without a browser:

| File                     | What it holds                                                           | Tested by       |
| ------------------------ | ----------------------------------------------------------------------- | --------------- |
| `backend.ts`             | typed calls and events                                                  | a fake in tests |
| `workspace.ts`           | reducer: tabs, the open tab, unsaved text, versions                     | `node --test`   |
| `game-tree.ts`           | `Plan` → the game view's rows; entries → the file view's rows           | `node --test`   |
| `names.ts`               | a typed name → a file name, or why not                                  | `node --test`   |
| `terminal.ts`            | reducer: entries, the 5,000 cap, clearing                               | `node --test`   |
| `test-results.ts`        | `tested`/`end` objects → sections, the open script's first, the summary | `node --test`   |
| `shell.tsx`              | the grid, the header and its buttons, keys                              | the real app    |
| `files-panel.tsx`        | the switch, the tree, New, the file buttons, the menu                   | the real app    |
| `editor.tsx`             | CodeMirror                                                              | the real app    |
| `settings.ts`            | the settings at the top of a script: read one, rewrite one              | `node --test`   |
| `window-editor.tsx`      | the window's form and its small copy of the window                      | the real app    |
| `terminal-panel.tsx`     | the Terminal                                                            | the real app    |
| `build.ts`               | when the game is checked, and the words for how it is                   | `node --test`   |
| `build-panel.tsx`        | the Build panel                                                         | the real app    |
| `problem-row.tsx`        | a problem, and words that open a file, for both of those                | the real app    |
| `games-dialog.tsx`       | first start, Open, New game, Add a game                                 | the real app    |
| `import-dialog.tsx`      | what to do with an addon or a picture whose name is taken               | the real app    |
| `map-pictures.ts`        | which picture a thing has on the map, and what is written for one       | `node --test`   |
| `renamed.ts`             | what scripts and maps have to say once a file is renamed                | `node --test`   |
| `addon-view.tsx`         | an addon, as `@splatlabsgames/addons-viewer` shows it                   | the real app    |
| `dialog.tsx`, `menu.tsx` | the modal and the right-click menu                                      | the real app    |
| `play.tsx`               | the play window and the answer window, which show the web player's view | the real app    |

### Details that are easy to get wrong

- **Text only.** Every line of a game, a test or an error is a React text node. A
  colored part is a `<span>` with a class by the color's name
  (`splat-studio-red`, …), never a style built from the game's text. `rainbow` gets
  a class too: a CSS gradient on the text is enough.
- **The Terminal** is `role="log"` with `aria-live="polite"`. It scrolls to the newest
  line unless the kid has scrolled up. It has a **Clear** button.
- **Test results:** show each script's section as its `tested` object comes; keep
  the open script's section first. A section is the script's name, then each test
  with `passed` or `failed`, and under a failed test each check with how it went and
  its line. The last line is the summary, in `splat test`'s own form: "3 tests: 2
  passed, 1 failed". `notTested` scripts are listed after it. Read
  `shared/test` for the exact words of a plain `splat test`, and match them.
- **`Dialog`** is a native `<dialog>` opened with `showModal()`: the browser then
  traps focus and closes it on Escape. Give it a label, and put focus on its first
  field.
- **Every control is reachable by keyboard and has a visible focus ring.** Buttons
  are `<button>`s with words, not only icons. Disabled buttons say why in a `title`.
- **The play window:** lines scroll, newest at the bottom; the answer box is off
  unless the game is asking; Enter sends; after sending, the answer is shown as a
  line of its own (`> 1`), as a terminal shows it. In answer mode, show only
  `ask.lines`, then `ask.wrong` if there is one (in the "bad" color), then the box.
- **The answer window** is made when an `ask` comes from a windowed game and raised
  (`Raise`). After the kid sends, Go waits 150 ms: if another `ask` comes (a wrong
  answer), the same window shows it; if not, Go closes the window.
- **Sizes:** main window 1100×720, at least 720×480. Play window 520×560. Answer
  window 420×260.

### Words on the screen

Short, plain, and the same word for the same thing every time.

- Buttons: Open, Save, Import, Export, Run, Stop, Test, Format, About, New, Send, Clear, Play
  again.
- Never "project", "directory", "workspace", "process", "stdin". Say "game",
  "folder", "file", "script".
- First start: "Make a new game, or open one you have." with **New game** and
  **Open a game**.
- No games yet, in Open: "You have no games yet." with **New game** and **Add a game**.
- Asking for a name: "What is your game called?", "What is the level called?",
  "What is it called?", "Which level is it in?".
- Run, Test and Format in the Terminal: "Playing Cheese Cellar…", "Testing Cheese Cellar…",
  "Testing rat king…", "Formatting Cheese Cellar…", "Stopped.", "The game is over."
- A message from `splat` (a problem, an error, a test result) is shown in `splat`'s
  own words. Don't reword it.

## Build and checks

- **`scripts/build-studio.mjs`** uses esbuild's JavaScript API (**Tried** with
  esbuild 0.28.2: 0.2 seconds; `main.js` about 580 KB minified with React, the
  library, FontAwesome and CodeMirror; `main.css` about 47 KB):
  `entryPoints: ["apps/studio/page/src/main.tsx", "apps/studio/page/src/play.tsx"]`, `bundle: true`,
  `format: "iife"`, `jsx: "automatic"`, `minify: true`,
  `define: {"process.env.NODE_ENV": '"production"'}`,
  `loader: {".woff2": "file"}`, `assetNames: "[name]"`,
  `outdir: "apps/studio/backend/web"`. Then copy `apps/studio/page/index.html` and
  `apps/studio/page/play.html` there. Empty the folder first.
- **`package.json`:**
  - `build:studio`: `node scripts/build-studio.mjs`
  - `build`: also `build:studio` and `go build -trimpath -o bin/ ./apps/studio/cmd/splat-studio`
  - `studio`: build, then run `bin/splat-studio`
  - `check:go`: run `build:studio` before `go vet` and `go test` (Go embeds the
    folder, so it must exist, as with `shared/engine/js`)
  - `lint`: `eslint host studio`. `typecheck`: also `tsc -p studio`.
  - `test:studio`: `node --import tsx --test apps/studio/page/test/*.test.ts`, and in `check`.
  - `studio:release`: `node scripts/build-studio-release.mjs`
- **Dependencies** (all `devDependencies`, as nothing is published from here):
  `esbuild`, `react`, `react-dom`, `@types/react`, `@types/react-dom`,
  `@splatlabsgames/ui` `0.1.4`, `@codemirror/state`, `@codemirror/view`,
  `@codemirror/commands`, `@codemirror/language`,
  `@fortawesome/fontawesome-svg-core`, `@fortawesome/free-solid-svg-icons`,
  `@fortawesome/react-fontawesome`. Use the versions the code-editor repo has, so
  the two stay alike.
- **`.gitignore`:** `apps/studio/backend/web/`. **`.prettierignore`:** nothing new should
  be needed (it follows `.gitignore`; check).
- **`eslint.config.mjs`:** the rule that forbids Node in `packages/game-core/src` stays as it is.
  Add `apps/studio/page/src`: no `node:*` imports, and only `backend.ts` may name
  `studioCall` or `studioEvents`.
- **`apps/studio/page/tsconfig.json`:** `jsx: "react-jsx"`, DOM libs, and it must include
  `packages/game-core/src/folder.ts` and what that imports.
- **`scripts/build-studio-release.mjs`:** the six targets of `scripts/systems.mjs`,
  into `dist/studio/`, each with `CGO_ENABLED=0`, `-trimpath`, and
  `-ldflags "-s -w"` (Windows: `-ldflags "-s -w -H windowsgui"`). Print each file's
  size. It makes plain executables: no installer, no `.app`, no signing.
- **CI** runs `pnpm check` on Linux, Windows and Mac already, so `go vet` and
  `go test` compile Studio on all three. Don't change the workflow files unless a
  step is missing. The release workflow, the npm packages and `release:build` don't
  change: Studio is not released by them yet.
- **`pnpm check` must stay green** after every step.

## Build order

Each step is small enough to review by itself. "Done when" lists what must be true
and shown in your report.

### Step 1: `splat run --json`

Everything in the section of that name. No Studio code yet.

Done when: `pnpm check` passes; `TestNoNetwork` is unchanged and passes; this works:

```bash
printf '1\nq\n' | bin/splat run --json examples/cheese-cellar
```

and prints `start`, lines, an `ask` with the menu's `lines`, and `end`; closing stdin
early prints `end` with `stopped`; no `.save` appears in the game's folder; a plain
`splat run` of the same game prints exactly what it printed before (compare the
output of the unchanged binary you noted at the start).

### Step 2: Go without a window

`shared/files/studio.go`, and in `apps/studio/backend`: `name.go`, `places.go`,
`settings.go`, `games.go`, `starter/`, `session.go`, `runner.go`, `child.go`,
`calls.go`. No Glaze, no page. `calls.go` is plain Go functions that a test can
call.

Tests (all with `SPLAT_STUDIO_GAMES` and `SPLAT_STUDIO_CONFIG` in `t.TempDir()`):

- Paths: `..`, absolute, backslash, a drive letter, an empty part, too deep, a
  refused name, a link that leads outside, a link that leads inside. All refused.
- List: hidden names and unlisted endings are skipped; the caps hold.
- Read and write: both line endings survive; not UTF-8 and over 1 MB are refused;
  `version` conflicts are found; a write is atomic (the old file is whole if the
  rename is made to fail).
- Create, mkdir, rename, delete: clashes ignoring case; the `game.splatscript` rule;
  delete lands in the trash.
- Games: new (the starter passes check, format-check and test); the name rules; add
  copies a game and skips links and hidden files, refuses a non-game and one that is
  too big, and picks a free name.
- Settings and recovery: round trips; a broken file reads as absent.
- Runner: the test binary starts **itself** as the child (the usual
  `TestMain` pattern: an environment variable makes it call `studio.Child`). A game
  is run, answered and ends; stopped while asked; stopped while busy (a script that
  waits); the child ends when its stdin closes; a flood of lines is capped; a test
  run is reported; only one child at a time.
- The dependency test: `apps/cli/cmd/splat` doesn't reach `apps/studio/backend`.

Done when: `pnpm check` passes with these.

### Step 3: A window

`shared/window/app.go` (and `app_darwin.go` for the menu), `page.go`,
`apps/studio/cmd/splat-studio/main.go`, `scripts/build-studio.mjs`, the `package.json` scripts,
and a page that only calls `boot` and lists the games' names.

Done when: `pnpm studio` opens the window on Linux; under
`xvfb-run -a bin/splat-studio` a screenshot shows the list (`import -window root`
and `xdotool` are on this computer); with `SPLAT_STUDIO_DEBUG=1` the inspector's
console shows no policy errors; `GOOS=windows go vet ./...` and
`GOOS=darwin go vet ./...` pass; `TestNoNetwork` passes unchanged.

### Step 4: Edit and save

The shell, the Files panel with both views (read-only trees: no New, Rename or
Delete yet), tabs, the editor, Save, the recovery file, the Terminal panel (empty),
the first-start screen and the Open modal with only the list.

Done when, by hand under `xvfb-run` with screenshots, in a scratch copy of
`examples/cheese-cellar` in the games folder: a script opens from each view; typing
shows the dot; Save and Ctrl+S remove it and the file on disk has the text, with
its line endings kept; two tabs keep their own text, undo and scroll place; closing
the window with unsaved text and starting again brings the tab back with its dot;
the view switch is remembered; a script whose text is `<img src=x onerror=alert(1)>`
shows as text everywhere it appears.

### Step 5: Run, Stop and Test

The header's buttons, the runner wired to the page, the Terminal's entries, the play
window and the answer window, test results.

Done when, by hand: `examples/cheese-cellar` is played for a few turns in the play
window and stopped; a game that `say`s `<b>hi</b>` shows those letters; a game with a
`window.splatscript` (see `tests/game/` for some) opens its own window, its `say`
lines reach the Terminal, and a question opens the answer window, which closes after
the answer; closing the answer window and pressing "Waiting for your answer" brings
it back; Stop ends each kind; closing the main window during a game leaves no
process (`pgrep -f splat-child` is empty); `kill -9` of Studio during a game leaves
none either; Test shows the open script's results first; Test from the right-click
menu tests one script; a failed test's line opens the file at that line; a script
that prints in an endless loop doesn't freeze the window.

### Step 6: Games

New game and Add a game in the modal; opening another game while one is open
(unsaved text is kept, the child is stopped).

Done when, by hand: a new game runs at once; a second game with the same name in
another case is refused with a reason; Add a game copies `examples/stolen-colors`
and opens the copy; the original is unchanged.

### Step 7: Making and changing files

The New button of game view, the buttons of file view, the right-click menu's
Rename and Delete, and `planFolder`'s problems under the tree.

Done when, by hand: each kind of thing can be made from game view and lands in the
right file with the text in "Game view"; a thing named like one that is there is
refused; file view can make, rename and delete a file and a folder; a deleted file
is in `.trash`; `game.splatscript` in a subfolder is blocked with its message; a
script three folders deep shows `splat`'s own problem for it.

### Step 8: Colors in the editor

**Built**, with a package of its own:
[`@splatlabsgames/codemirror-lang-splat-script`](https://github.com/splatlabsgames/codemirror-lang-splat-script)
is Splat Script for CodeMirror 6, in its own repo and on npm. It asks the language's
own `roles` what each word is, and brings the indents too.

`apps/studio/page/src/language.ts` gives it the words that `splat` plays the game with
(`languageFor` in `packages/game-core/src/reading.ts`), with the window's words when the game has a
`window.splatscript`. The colors are the code-editor widget's, in `page.css`. `.json`
and `.txt` files have none. It adds 278 KB to the page.

A wrong color is fixed in the language, and how typing feels in the package.

### Step 9: Six builds and the write-up

`scripts/build-studio-release.mjs`; `CONTRIBUTING.md` (how Studio fits, how to run
it, the two rules that changed: who saves scripts, and the second kind of window);
`README.md` (a short section); `CHANGELOG.md`.

Done when: all six build from this computer, with sizes listed; `bin/splat` is no
bigger than before beyond what Step 1 added, and behaves the same; the report
includes "The hand test on a Mac and on Windows" below, filled in as far as it can
be here (nothing can: say so).

### Step 10: The window editor

Built. See "After the first version".

## What to report

At the end of each step: what you built; what you ran and what it showed (commands
and results, screenshots' paths); what you could only compile and not run (always:
Mac and Windows); anything that differs from this plan and why; every question you
had to answer yourself. Say plainly if a check failed.

### The hand test on a Mac and on Windows

Nobody has run Studio on either. Whoever does should check, and write down:

1. It starts by double-click. (A plain Mac executable also opens a Terminal window:
   expected until there is an app bundle. On Windows no console window appears.)
2. The window has the system's title bar. Windows: no menu bar. Mac: the application
   menu and Edit only.
3. Cut, copy, paste, undo and redo work in the editor with the system's keys.
4. Documents/Splat Studio is made. Mac: the system's question about Documents
   appears once and, when allowed, never again.
5. New game, type, Save, Run, answer, Stop.
6. A windowed game: its window opens, the answer window opens and closes.
7. Close Studio during a game: no process is left (Activity Monitor / Task Manager).
8. End Studio's process from the system during a game: no process is left.
9. Start Studio twice: say what happens. (Nothing guards against it yet.)
10. Windows: Studio's window and a game's window open together without an error
    about the web view's folder (they use different folders: `%APPDATA%\splat-studio.exe-schemes`
    and `%APPDATA%\splat-studio.exe`).
11. Windows: the web view asks for WebView2. Say what a computer without it shows.
12. Import an addon with the button. Then drop one on each of these in file view: a
    folder, a script in a folder, a shut folder, the top row, and the empty space under the
    tree. Each time the outline and the line over the buttons show where it will go, and it
    goes there. In game view, drop one on a level, and on a group. Drop one on the panel's
    header, on its buttons and on the editor: nothing happens. Do it with a picture too.
13. Export a picture and an addon, also over a file that is there: the dialog asks first.
    Type a name without its ending: it is added.
14. Export the game with the header's button. The notice is over the Files panel's
    buttons, and names a file a game can't use, like `notes.docx`. Put a mistake in a
    script and press it again: the Terminal shows the problem, and no dialog opens.

## Traps

- **Go embeds a generated folder.** `go build`, `go vet` and `go test` fail until
  `pnpm build:studio` has run, as with `pnpm build:host`.
- **A window belongs to the program's first thread.** Lock it in `init`, in both
  modes. The child may open a game's window.
- **Never call a dialog or anything that blocks on the UI thread.** A bound function
  is already on another goroutine: block there.
- **`OnClose` runs after the window is gone.** Nothing can be asked then, and
  nothing can be sent to that page.
- **Scheme handlers run on the UI thread.** Serve from memory and return at once.
- **The scheme response has no headers.** The policy is the `<meta>` tag. A page
  without the tag has no policy: a test must check that every embedded `.html` file
  has it.
- **FontAwesome's own `<style>`** (above).
- **Windows needs `-H windowsgui`** or a console window opens with Studio. Then
  `fmt.Println` goes nowhere: errors at start need a visible place. Write them to
  `<config>/last-error.txt` as well as stderr.
- **Windows: one set of schemes per process.** Every window of Studio must be made
  with the same `SchemeHandlers`. The child registers none, and so uses another
  folder: that is why the two don't clash.
- **Mac: no Edit menu, no copy and paste.** (above)
- **A plain `splat run` must not change.** The host's `ask` gains fields, and the
  lines are still pushed as before. Compare outputs.
- **`.save`.** A game's own files are there. Studio never lists, opens or copies it.
  A script that reads `scores.json` gets the copy in `.save` once the game has
  written one, even if the kid edits the one beside the scripts: `splat` already
  writes a note about that, which will show in the Terminal. Don't hide it.
- **`pnpm` is strict.** Import a package only if it is in this repo's
  `package.json`, even when the library depends on it too.
- **Prettier checks every file**, this one too. Run `pnpm format` before `pnpm check`.
- **Tests must never open a window** or touch the real Documents folder.

## Not in the first version

Find and replace; problems underlined as
the kid types (`splat check` has no `--json` yet); auto-complete; a dark look;
renaming or deleting a game; emptying or restoring the trash from Studio; "start
over" that removes what a game wrote; choosing a seed or a level to start at;
remembering the window's size and place; more than one Studio window; an app icon,
a Mac app bundle, installers, signing, updates, and releasing Studio at all.

## After the first version

These were talked through and **decided in outline**. The two editors are built.
Of "Pictures and addons anywhere in the game", steps 1 to 3 are.

### The window editor

**Built.** In game view, clicking Window opens a form for `window.splatscript`'s
values beside a small copy of the window, like Visual Basic's form designer.

- The script stays the only source of truth. The form reads and rewrites the
  settings written out at the top of the script (`my columns = 16`, …). **Design**
  and **Code**, over it, show the form or the script's words. File view opens the
  words, and so does a line of the Terminal that leads into the script.
- **Design and Code are one switch of two halves** (**Decided**, 2027-01-01), as wide
  as the form, with the half that shows in gold. As two buttons they looked like the
  tabs right over them. It is the same switch over a level's map, and **Game** and
  **Files** over the files are one like it (**Decided**).
- **A bar between the boxes and what is beside them makes the boxes wider or narrower**
  (**Decided**), for the window and for a map alike. It is dragged, or moved with the
  arrow keys, as the bar over the Terminal is (`SideHandle` in `apps/studio/page/src/handle.tsx`).
  **Proposed:** the width is in dots, from 200 to 600 and no more than half the room,
  300 to begin with, and it is kept between two starts as `sideWidth` in the settings.
- **A bar like it is between the files and the rest** (**Decided**, 2027-01-01), and
  makes the files wider or narrower. It is not there while the files are put away.
  **Proposed:** from 200 to 500 and no more than half the room, 300 to begin with,
  kept as `filesWidth`.
- **The switch and the boxes under it are in one grey box** (**Decided**, 2027-01-01),
  for the window and for a map alike, so they are seen as one part of the page, apart
  from the files and from what is beside them. In Code the grey box is round the
  switch alone, so the switch stays where it was. **Proposed:** the grey is the ui's
  `--splat-row-edge` with `--splat-row-edge-hover` for its edge, and the boxes are as
  far from its edge as they are from each other. It is drawn in `shell.css` only: the
  switch is the shell's and the boxes are each editor's.
- **The room between any two boxes is the same everywhere** (**Decided**), as between
  the cells of a table: the files, the tabs, the editor, the Terminal, the boxes of a
  map and the map, and round them all. A bar that is dragged is in that room and as
  wide as it. It is one number, `--splat-studio-gap` in `shell.css`, which is 12 dots
  (**Proposed**).
- **The settings are in boxes, by what they are about** (**Decided**), drawn and shut
  as a map's are (`apps/studio/page/src/box.tsx`). Which settings go together, and the names,
  are **Proposed**: **Title and icon**; **Cells and color** (columns, rows, tile size,
  perspective, background); **Size and place** (width, height, state, x, y).
- **`apps/studio/page/src/settings.ts`** reads and rewrites a setting with what the language
  has for its block editor (`splat.blocks.read` and `write`, `blockSegments`,
  `withSlot`, `insertWords`), so there is no second parser. It knows which line is
  which setting from the language's own example of each word. The last line of a
  setting wins, as in the language. After every change it reads the script again,
  and changes nothing when the value isn't what was asked for.
- A value that is worked out (`my rows = @many`) is "Set in the script.": its box is
  off. A value the language refuses (`my background = "blurple"`) is said under its
  box, and a new value takes its place on the same line.
- Changing a box rewrites only that line, or adds the line under the last setting at
  the top. An emptied box takes the line out. Nothing else in the script moves.
- A change goes into the code box as typing does (`EditorHandle.type` in
  `editor.tsx`), so the dot, Save, Run and what is kept of unsaved work are as for a
  typed change. The code box stays where it is, hidden, and Ctrl+Z and Ctrl+Y in the
  form are its Undo and Redo.
- **One drawing for both windows.** `packages/web-player/src/draw.ts` draws the background and the
  cells. The game's own window uses it (`shared/window/page/src/main.ts`, built into
  `shared/window/page.html` by `pnpm build:window`), and so does the form's small
  copy. What is left out of the script shows as `splat` would open it (`USUAL_MODE`
  and `opensAt` in `packages/game-core/src/reading.ts`).
- **The icon** is picked from the game's PNG files. The page shows a picture of the
  open game from `app://studio/game/<path>`: `page.go` asks `Game.Picture` in
  `shared/files/studio.go`, which gives only a PNG, JPEG or WebP file of the game (told
  by its first bytes), 4 MB at most, and no link, hidden file or path outside it.

### The level editor

**Built.** In game view, each level of a game with a window has a **Map** row. It
shows the level as the game's window draws it, beside boxes of what can be put on it.

- **The files stay the only source of truth.** Scenery is in
  `levels/<level>/level.json`, beside `level.splatscript`: a `key` that says which
  addon or picture each character is, by its path from there, two layers of rows, `ground` and `on top`, and the cell
  the `hero` starts in. A thing's place is in its own script (`my picture`,
  `my column`, `my row`, `my direction`). The map only reads and rewrites those, and
  `splat` reads the same files to draw the level (`packages/game-core/src/level.ts`,
  `packages/game-core/src/drawn.ts`).
- **Design** and **Code**, as for the window: the map, or the words of `level.json`.
  File view opens the words. In Design, for the window too, the switch is over
  the form only, and the map or the window's picture begins as high as they do
  (**Decided**). In Code it is over the words.
- **A box for each kind of thing that is put on a map** (**Decided**, 2027-01-01). Each
  is drawn as the Files panel is, and opens and shuts by its header. They are in the
  order they are drawn:
  - **Scenery**: pick an addon or a picture, and press or drag on the map to paint with it. One
    drag is one change. Picking it again lets go of it.
  - **Images**: the **Image** button, and a list of the images on the level. See
    "Images on a map", below.
- **Every script in a level's folder is on its map** (**Decided**, 2027-01-01). Adding a
  `.splatscript` is what puts a thing there, and a script is never in a box. (There was a
  **Things** box, where dragging a picture onto the map made a thing, with a list, "Not on
  the map". Both are gone.)
  - **A thing whose script doesn't say where it is is in the first empty cell**
    (**Decided**), in the game too. `packages/game-core/src/places.ts` has the rule for both, so they
    show the same. Nothing is written in the script until the thing is dragged. So it can
    be in another cell when something else takes its cell, or leaves one before it.
  - **Things are always there to press** (**Decided**), whichever box was last pressed in:
    a press picks one, a drag moves it and rewrites its `my column` and `my row`, and two
    presses open its script. Not while a picture is picked to paint with or to put down,
    while Erase is on, or while the hero's start is being moved.
  - **New makes a thing** (**Decided**), with the first empty cell written in its script.
    Its picture is the one beside its script, or is picked with **Its picture**.
  - **Proposed**, chosen while building:
    - Scenery that is `on top` is in the way of a thing, and so is the hero's start. The
      ground and images aren't. Things take their cells by name. When no cell is empty, a
      thing is on the scenery, and in a full level it is in the top left cell.
    - With only a column or only a row, it is in the first empty cell of that. What a
      thing leaves out, its family may say.
    - A level with no `level.json` is as big as the window, in the game as on the map.
    - On the map of the level it is made for, a new thing is picked and the map stays
      open. Anywhere else New opens its script, as for all it makes.
    - A thing is over the images, so a press picks it before an image, but for the marks
      on the corners of the picked image.
    - Escape lets go of a thing, or of what was picked to paint with.
- **A press on the map is for the box that was last pressed in** (**Decided**). No box
  shows that it is the one: what shows is the picture that is picked in it, which has
  a gold edge (**Decided**; a gold ring round the whole box was built first, and taken
  out). So only one picture is picked at a time: pressing in another box, or Erase,
  lets go of what was picked. Opening a box is a press in it. Shutting the box that
  presses are for leaves none, and a press on an empty cell then says "Open Scenery or
  Images first." A thing stays picked in another box, until something else is.
- **What is picked has its settings in a box of their own, Settings, over the other
  boxes** (**Decided**). It is only there when what is picked has settings:
  - **Something to paint with:** "It goes" **On the ground** or **On top**.
    These are the two layers of `level.json`. (They were two buttons in Scenery.)
  - **An image on the map:** its width and its turn as numbers, **To the front**, **To
    the back** and **Take off the map**.
  - **A thing on the map:** the way it faces, a list that writes `my direction`,
    **Its picture**, and **Open its script**.
- **When nothing that is picked has settings, that box is the level's own, Level**
  (**Decided**): its columns and rows, where the hero starts, the hero's picture, and the
  kinds of scenery in it. It begins open (**Decided**), as Settings does.
- **Erase is a button of its own** (**Decided**), and no longer a "Rub out" among the
  scenery. The rest of it is **Proposed**:
  - It is under the map, on the right of the line that says what is in the cell
    (**Decided**), so it is in sight wherever the boxes are scrolled to.
  - While it is pressed, a press on the map is for erasing and nothing is picked in a
    box. A press in a box, Escape or Erase again ends it, and the last two go back to
    the box that presses were for.
  - A press erases what is uppermost there: an image, or else the cell's scenery,
    first what is on top and then the ground. A drag goes on to erase the scenery of
    each cell it passes, one layer a cell, as one change.
  - A thing isn't erased, as it is a script: a press on one says so, and a drag passes
    it by. The hero's start isn't either: Level has **Take the start away**.
- The rest of the boxes is **Proposed**: choices made while building, which Sean has not
  confirmed.
  - **Each addon keeps its own layer** while the map is open. When it is first picked,
    that is On top if the level has it only there, and else On the ground. So a tree
    that is painted over grass stays on top the next time. It is in no file.
  - **The hero's start is moved with a button**, **Move the start**, in Level: the next
    press on the map, or Enter, puts it there, and Escape lets go. (Level was a part of
    the drawer that took every press on the map.)
  - **Which boxes are shut is kept for as long as Studio is open**, and not between two
    starts of it.
  - **Picking something brings its settings into sight:** the boxes scroll to the top.
  - **What couldn't be done is said under the map**, before what is in the cell, as a
    box may be out of sight.
- **Images on a map.** One **Image** button opens a box with the game's pictures.
  Picking one closes the box, the picture follows the pointer over the map, and a
  press puts it there. It is as big as the window draws its own dots, and no bigger
  than the level.
  - A press picks an image, and a drag moves it. It can be anywhere, not only on
    whole cells.
  - The picked image has a square on each corner and a round mark just past it.
    Dragging a square resizes it: it keeps its shape, and the corner across from it
    stays where it is. Dragging a round mark spins it about its middle, by whole
    degrees, and it is straight when it is within 5 degrees of that.
  - Its width and turn, its order and **Take off the map** are in Settings (above).
  - They are in `level.json`, as `images`: each with its `file`, the `column` and
    `row` of its middle, its `width` in cells, and its `turn` in degrees. The list is
    the order they are drawn, over the scenery and under the things. An image has no
    script.
  - One whose file the game doesn't have shows as a "?", as a cell or a thing does.
  - After an import the map asks for its pictures again, so one that was replaced
    shows as it is now.
- A thing whose script works its place out (`my column = @x`), or puts it outside the
  level, can't be shown in a cell. A line under the map says which, and why
  (**Decided**; the words are in `apps/studio/page/src/not-on-map.ts`).
- **The row is there before the file is.** A level with no `level.json` opens as an
  empty map of the window's size, and the file is made when the map is first saved
  (`begun` in `workspace.ts`).
- **A level can be bigger than the window.** The part the window shows is inside a
  dashed line, and the rest is darker.
- **With the keyboard:** the arrow keys move a cursor over the cells, Enter or Space
  presses the cell, and Delete erases the cell's uppermost scenery. With Erase pressed,
  Enter erases as a press does. In any box, Enter on a thing picks
  it up, the arrows carry it, and Enter puts it down. In Images, Enter picks the
  image under the cursor, the arrows move it by a quarter of a cell (a whole one with
  Shift), `+` and `-` resize it, `[` and `]` turn it by 15 degrees, Delete takes it
  off, and Escape lets go. A picture from the box goes with the cursor, and Enter
  puts it down. "In Images" means that box was the last one pressed in. Under the map
  a line says what is in the cell, or what is picked.
- **Every change goes through the open files** (`workspace.ts`): it shows a dot, is
  kept as unsaved work is, and Save and Run write it. A thing's script that the map
  changed is unsaved without a tab (`loaded`), and Save on a map saves it too.
  New writes a thing's file at once.
- **Undo and Redo** on a map are its own (`changeMap` and `stepMap` in `shell.tsx`),
  as one change can be in two files. Each takes back or does one change, and both
  forget what was done when something else changed those files since.
- **Nothing new in Go for the map.** The page reads each `addon.json` and script as it
  reads any file, and shows a picture from `app://studio/game/<path>`.
- `apps/studio/page/src/level-edit.ts` has the changes to a map, and `apps/studio/page/src/placed.ts`
  the reading and rewriting of a thing's place, both without a page and both tested.
  `apps/studio/page/src/level-editor.tsx` is the map and its boxes, and `apps/studio/page/src/box.tsx`
  draws one: the library's own `Drawer` keeps to itself whether it is shut. It draws with
  `packages/web-player/src/draw.ts`, as the game's window does.

**Not built:** deleting a thing from the map (the Files panel does), zooming or
scrolling a very big level in comfort, cropping or flipping an image, and opening a
picture to look at it. (An addon's own view is built: see "An addon's
view".)

### Pictures and addons anywhere in the game

**Built.** Planned and built on 2027-01-01. It changed `splat` as much as Studio, and
replaces parts of "Addons", "Images", "An addon's view" and "The level editor".

**The problem.** All of a game's addons have to be in `addons/`, and all its pictures in
`images/`. That gets hard to find your way in as a game grows. And a thing whose script
has no `my picture` is a "?" on the map and isn't drawn in the game, even when a picture
of it is right there.

**Decided:**

- An addon or a picture can be in any folder of the game. `gnome.addon` can sit beside
  `gnome.splatscript`.
- An addon in a game is always **one `.addon` file**. Import doesn't unpack it.
- Addon folders (`addons/hammer/addon.json`) stop working. They were never in a release.
- With no `my picture`, a thing shows the addon or picture beside its script that has the
  script's name.
- Nothing here changes the language. `my picture` is there already, and the spec leaves
  it to the game which pictures there are and "what a thing shows when its script doesn't
  say".

The rest is **Proposed**.

#### Which file it is

**Decided:** what is written is a path, and it starts from the folder of the script it is
written in. A name alone, `"foo"`, works only when `foo.png` or `foo.addon` is in that
same folder. Everything else needs the path. The game is never searched for a name.

In `levels/den/gnome.splatscript`:

| Written                               | The file                                                    |
| ------------------------------------- | ----------------------------------------------------------- |
| `my picture = "elf"`                  | `levels/den/elf.addon`, or `levels/den/elf.png`             |
| `my picture = "elf.png"`              | `levels/den/elf.png`                                        |
| `my picture = "../../images/foo.png"` | `images/foo.png`                                            |
| Nothing                               | `levels/den/gnome.addon`, or `levels/den/gnome.png`, if any |

The hero's script works the same way from the game's folder, where it is:
`my picture = "images/foo.png"`. So does `my icon` already, in `window.splatscript`.

The details are **Proposed**:

- One function works out the file, in the host (`packages/game-core/src/picture-path.ts`), for `splat`
  and Studio both. It gets the words, the folder they are written in, and the paths of the
  game's addons and pictures.
- A file counts when it ends with `.addon`, `.png`, `.jpg`, `.jpeg` or `.webp`.
- **Only a name alone can leave out its ending.** The endings are tried in that order, so
  `gnome.addon` is used before `gnome.png`. Writing the ending picks the other one.
- Capitals don't count, so a game works the same on every system. Otherwise a name has to
  be the file's own: a space, `_` and `-` are no longer the same.
- **`level.json` has the same rule**, from the level's folder:
  `"key": { "g": "../../addons/grass.addon" }` and `"file": "../../images/tree.png"`.
  `key` takes a picture as well as an addon. `file`, in `images`, takes only a picture.
- **No such file** is the error `picture/not-found`, which says where it looked. It
  replaces `picture/no-addon`, `level/no-addon` and `level/no-image`. A path that leads
  out of the game is an error too, `picture/outside-game`.
- **The script's own name is used only when it has no `my picture` at its top.** One that
  is set in a rule takes over when the rule runs. `{Gnome}'s picture` is still nothing
  when no script has set it.
- **If a file found by the script's name can't be drawn,** that is a warning and not an
  error, as no script asked for it. A sound addon beside a script is such a file.
- The language allows 64 letters in `my picture`, and the path counts. That is enough for
  a file of any name Import gives in `addons/` or `images/`, from a level's folder.

Chosen while building step 2, and so **Proposed** too:

- **A path in a family's script starts from `families/`**, where that script is, for every
  thing in the family. The family's picture comes before the file beside the thing's own
  script.
- **The same words for two files** in a thing's script and its family's are the error
  `picture/two-files`. The game is only told the words of a picture, and not which script
  they came from. The message says what to write instead.
- **A file that is there and can't be drawn** is `picture/cant-draw`: an error when
  something names it, and the warning above when it is only beside the script.

**A plain picture on a thing or in a cell** is one cell wide. Its height follows its own
shape, and it stands on the bottom edge of the cell, as a tall addon does. It looks the
same whichever way the thing faces.

#### How an addon is read

**A file in an addon has a path**, as if the addon were a folder:
`levels/den/gnome.addon/walk-down.png`. The host, the game's window and Studio's page all
name it that way, where they have `addons/gnome/walk-down.png` today. Only Go knows that
it is in a zip.

- **Nothing is unpacked to the disk.** Sean said a temporary folder is fine. None is
  needed: the window already gets each picture's bytes from Go, not from a file. So there
  is nothing to clean up after a crash, and no old copy to show by mistake.
- **Only the needed part of a zip is read.** To list a game's addons, Go opens each one
  and reads its `addon.json`. A picture or a sound is read when it is asked for. Open an
  addon once for all the pictures a game shows from it.
- **An addon is checked each time**, since a file can be copied into a game without
  Import. Reading the list uses the same rules for names and sizes as `ReadAddon`.
  `splat check` also does the full check that `splat import` does, hashes too.
- **A broken addon doesn't stop a game that doesn't use it.** It is an error where
  something names it. Else `splat check` gives a warning.
- The limits stay: 500 addons, 4 MB for a picture, 16 MB for all that a
  game shows, and no links anywhere on the way to a file.
- The limit of 2,000 pictures is gone. Pictures past it were left out without a word, and
  would now be "not found". The limit of 20,000 files and folders in a game is enough.
- A _folder_ whose name ends in `.addon` is no addon.

What changes in the code:

| Where                                                               | Change                                                                                                                                                                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/files/looks.go`                                             | `Looks` walks the whole game. Addons and pictures are listed by path. `drawing` allows any listed picture, and a file in any `.addon`. It still decides what a picture is by its first bytes            |
| `shared/files/addon.go`                                             | Keeps the file's bytes as they came. `putAddon` writes one file. New: read one file out of an addon that is in the game                                                                                 |
| `shared/files/image.go`                                             | `PutImage` takes the folder to put it in                                                                                                                                                                |
| `shared/files/format.go`, `packages/game-core/src/folder.ts`        | The rule that leaves out scripts in `addons/` goes, with `isInAddons`: an addon's scripts are in its file                                                                                               |
| `packages/game-core/src/messages.ts`, `shared/engine`               | `Folder.addons` by path, and `Folder.images` with paths. New: `Folder.broken`, why each unreadable addon can't be used, by path                                                                         |
| `packages/game-core/src/drawn.ts`, `packages/game-core/src/game.ts` | The same words can mean two files in two folders. So `looks` is kept by file, and each script has its own list of which file each of its paths is. `pictureOf` gets the thing as well as the name       |
| `packages/game-core/src/level.ts`                                   | `isImageFile` allows a path                                                                                                                                                                             |
| `packages/web-player/src/draw.ts`                                   | A cell or a thing can show a plain picture (`Mode.images`), sized by `ownSize`                                                                                                                          |
| `shared/files/studio.go`                                            | `List` gives a new kind, `addon`. `Picture`, `Sound` and `Read` take a path into an addon. `Write`, `Rename` and `Delete` refuse one. Such a path may have 9 parts: 8 for the addon, and the file in it |

#### Import

- It **checks the file and copies it**, byte for byte. So an addon taken out of a game is
  the one that Splat Labs exported.
- Its name is the file's own, made safe as today. (Now it comes from the folder in the
  zip.)
- **The Import button and `splat import`** put an addon in `addons/` and a picture in
  `images/`, as today. Those are ordinary folders with no meaning of their own.
- **A dropped file goes in the folder it is dropped on.** See "Dropping files", below.
- **Replace it**, **Keep both** and **Cancel** ask about a file of that name in the same
  folder.
- On the command line, a file is put elsewhere by copying it there.

#### Dropping files

**Decided:** the Files panel is no longer one place to drop on. Each folder is its own,
and so is the game's own folder (the root). The empty space under the tree counts as the
root. This replaces "The whole Files panel takes a drop" in "Addons".

The details are **Proposed**:

- **A folder's place** is its row and the rows of the files right in it. So a drop on
  `gnome.splatscript` puts `gnome.addon` beside it. Over a folder inside another, the
  inner one counts. A shut folder takes a drop on its row, and opens afterwards.
- **The root's place** is the top row of file view, the files right in the game's folder,
  and the empty space under the tree.
- **In game view** the levels are the only folders that show. A level's place is its row
  and the rows in it. Everything else there is the root's, the Addons and Images groups
  too: those list files from anywhere, and aren't folders.
- **Only the folder that would get the file is outlined**, and never the whole panel. A
  line over the panel's buttons names it while the file is held there: "Put it in
  levels/den", or "Put it in the game's folder".
- The panel's header and its buttons take no drop, and neither does the rest of the page.
- Files that are dropped together all go in the same folder.
- What kind of file it is doesn't matter: a picture that is dropped on `addons/` goes in
  `addons/`. Only the Import button picks a folder by kind.
- The page settles the folder at the moment of the drop, and sends it: `import.drop` and
  `import.take` get a `folder`, `""` for the root. Go checks it as any path from the page,
  and refuses one that isn't there any more. What waits for **Replace it** or **Keep
  both** remembers its folder.
- On Linux the page hears of the drag and the drop, and only the files come from Go. The
  web view there says which row the pointer is over (**Tried**), so the folder is worked
  out the same way on every system.
- The outline of a folder is round its row and every row in it that shows, also those of a
  folder inside it. The root's is round the whole tree.
- The line that names the folder is over the last rows of the tree, and not under them: the
  rows would move under the pointer.
- Which folder a row stands for is a function in `apps/studio/page/src/game-tree.ts`, tested without
  a page.

#### In Studio

- **File view** lists `.addon` files. Clicking one opens the addon's view.
- **Game view** keeps its Addons and Images groups, with all of them wherever they are.
  Two of the same name show their folder too: `den/gnome`.
- **An addon can only be looked at.** Its tab is `gnome.addon`, with no Design and Code
  buttons, since there is no `addon.json` to edit any more. To change an addon, export it
  from Splat Labs again and import it with **Replace it**.
- **The map finds pictures with the same function as `splat`**, so it shows what the
  game will.
- **The picked thing has an "Its picture" button**, and so does the hero, on the **Level**
  part. It opens a box with the game's addons and pictures, like the one for images, and the
  choice is written as `my picture`. **The one beside its script** takes the line out, and
  is only there when there is one.
- **A "?" says how to mend it**, in the line under the map: "gnome has no picture. Pick
  one, or put gnome.png beside its script." For a file that isn't there, it gives the
  words of `splat`'s problem.
  - The line under the map says it for the cell that was pressed last, or the cursor is in:
    for a thing, the hero, an image and scenery.
- **Proposed**, chosen while building: for a thing whose family has a picture, the box has
  **Its family's** and not **The one beside its script**, as that is what shows when the
  line is gone. The button has under it what the picture is now, and where it comes from.
  Save on a map saves the hero's script too, as it can be changed there.
- **Scenery** has the game's pictures as well as its addons.
- **What Studio writes:** the path from the script's or the level's folder, with its
  ending, so the kid never has to type a `../`. For a file right beside the script that is
  only its name: `gnome.png`.
- **Renaming keeps what every thing looks like.** Before a file, a script or a folder is
  renamed in file view, Studio notes which file each path in the game leads to. Afterwards it
  rewrites only the paths that now lead to another file, or to none. A thing that showed
  the file beside its script, and no longer would, gets a `my picture` line. The changes
  go through the open files, as the map's do.
  - Renaming outside Studio changes nothing in the scripts. `splat check` then says what
    isn't found.
  - **Proposed**, chosen while building (`apps/studio/page/src/renamed.ts`):
    - A file that had nothing unsaved is saved at once, as the rename is on the disk at
      once too. One with something unsaved gets the new path in what is typed, and is the
      kid's to save.
    - A line over the panel's buttons says which file was changed, or how many were. The
      bar over the editor says what couldn't be written, such as a path that is too long.
    - The paths in rules are rewritten too, and the words that a rule compares `my picture`
      with. So are `my icon` and the paths in each `level.json`, which is then written
      as the level editor writes it. `{Gnome}'s picture == "hat.png"` in another's script
      isn't.
    - Undo on the map begins anew after such a rename: an older step would bring back a
      path that leads nowhere.
    - A picture that is given the name of a script with no picture becomes that thing's
      picture. That is how a kid gives it one.
    - The names of levels and families in scripts, like `{den}`, are the kid's to change.

#### Order to build in

Work in the main checkout (the worktree in "Rules for the builder" is gone). `pnpm check`
passes after each step, and `README.md`, `CHANGELOG.md` and `screen.md` are changed in the
step that changes what they say. Steps 1 and 2 belong in the same release, so that no
release has addon folders or an `images` list that only looks in `images/`.

1. **One file for an addon. Built (2027-01-01).** Go and the host read `.addon` files by path, Import copies
   them, and Studio lists and shows them. A name is still looked for in `addons/`, as
   today, until step 2.
   - The test games `level-drawn`, `level-images`, `level-two` and `level-wrong` have
     addon folders. Pack each into a `.addon` with its files stored and not compressed, so
     that `packages/game-core/test/support/shared.ts` can read `addon.json` out of it without a zip
     library. Add `*.addon binary` to `.gitattributes`.
   - **Tests:** an addon that was copied into `addons/` by hand is drawn.
     A broken one that nothing uses only gives a warning. A link, a path such as
     `gnome.addon/../x`, a picture over 4 MB and a file that isn't a picture are each
     refused. An imported file has the same bytes as the original.
2. **Paths. Built (2027-01-01).** `picture-path.ts`, plain pictures on things and in cells,
   and paths in `level.json`. The map finds and writes paths with the same function, and
   its **Image** box has every picture of the game.
   - The test game for it is `level-beside`.
   - **Tests:** every row of the table and every rule under it. Two levels that each have
     a `gnome.png` beside a `gnome.splatscript`, each showing its own. A name alone whose
     file is only in another folder is an error.
3. **The map. Built (2027-01-01).** "Its picture", the "?" line, and pictures in
   Scenery. Which picture a thing has, and what is written for one, is in
   `apps/studio/page/src/map-pictures.ts`.
   - **Tests:** `apps/studio/page/test` for the path that is written for a file beside the script, in another
     folder, and in the game's own.
     **By hand:** put `gnome.png` beside a script that is a "?", and it shows on the map
     and in the game.
4. **Dropping on a folder, and renaming. Built (2027-01-01).** The drop was tried by hand
   on Linux only.
   - **Tests:** the folder of every kind of row, in both views. Rename a picture, a script
     and a folder that has both, and every thing looks the same before and after.
   - **By hand, on each system:** drop a file on a folder, on a script in a folder, on a
     shut folder, on the top row and on the empty space. Each time the outline shows where
     it will go, and it goes there. A drop on the panel's header or buttons does nothing.
     It is an item of "The hand test on a Mac and on Windows".

Games that were made before this, Sean's own included, need their addons imported again.
In them `my picture = "goblin"` and a `level.json` with `"grass"` or `"tree.png"` need
paths too, unless the file is moved beside them.

#### Not in this plan

- **`[Icon = "gnome.png"]`**, a line that the language would ignore and only Studio would
  read. It was where this began. A thing the player sees needs a real picture, which this
  plan gives it. The idea is kept for things that are meant to be unseen, like a trap. It
  would be a change to the language.
- Opening a picture to look at it, and dragging files from folder to folder in the Files
  panel.

## Still open

For Sean. The first six are the **Proposed** choices that matter most.

1. **No "Save changes?" question, ever** (hot exit). The other way is a hook into
   each system's window so closing can be stopped, most of which can't be tried here.
2. **`splat run --json`** as written, including: the end of stdin stops the game,
   and such a run never keeps the player's place.
3. **Studio's own process owns the play window and the answer window**, as second
   web views. Tried on Linux only.
4. **A text game's `say` lines go to the play window only**, not also to the Terminal.
5. **Run always passes `--debug`**, so logs show, and so a windowed game shows the
   edges of its cells. Should logs and the grid be two options?
6. **Delete goes to Studio's own trash folder**, not the system's.
7. Studio's own `Dialog` and `Menu` for now, or add them (and `onMenu`) to
   `@splatlabsgames/ui` first?
8. (Answered: the editor's colors have a package of their own, Step 8.)
9. Should Studio open loose scripts that aren't in a game?
10. Should a kid be able to rename or delete a game from Studio?
11. Two Studios at once: allow, or bring the first to the front?
12. How Studio reaches kids: its own download, an installer, part of the npm package?
13. The name.

## What was built differently

Where the program and the plan disagree, the program is right:

- **The view switch is two buttons**, "Game" and "Files", with the one that shows
  pressed. A switch has no words for its two sides. (Since 2027-01-01 they are drawn
  as the two halves of one switch: see "The window editor".)
- **Closing a tab keeps its unsaved text.** Opening the file again brings it back, and
  Run saves it. Nothing is asked, as when the window closes. An unsaved file also has
  a dot in the tree, so a closed one can be found.
- **Game view has a last group, "In the wrong place"**, for scripts that `planFolder`
  puts nowhere. Else a kid couldn't find them there.
- **What is said about a file is over the buttons of file view**, not under them:
  "Sure? Delete" has to stay under the pointer.
- **Many lines are drawn in blocks of 100** (`long.ts` and `long-list.tsx`, in
  `packages/web-player/src`), and Go sends
  at most 250 at a time. With a row for each of 5,000 lines, every update took the
  web view half a second, and Stop took 17 seconds in a script that says things for
  ever. Now it takes 0.3. The oldest go 100 at a time, so 4,901 to 5,000 are kept.
- **The menu key on Linux** is kept from WebKit and given to the page (see
  `shared/window/keys_linux.go`). In the editor it opens nothing there: a right-click
  does, and the keys for copy and paste work.
- **The font's license is beside the font**, in `apps/studio/page/`, not in `licenses/`: all that
  is there goes into `splat`'s own release.
- **Files of the page:** `new-dialog.tsx` has the New dialog and `handle.tsx` the bar
  over the Terminal. `test-results.ts` is in `terminal.ts`.
- **The play window shows the web player's view.** What a play window shows
  (`playing.ts`), the colored text (`words.tsx`), the lines, the box for an answer and
  their styles are in `packages/web-player/src`, which a page that plays a game shows
  too. So a game looks the same in Studio and on a site. `play.tsx` only gets the
  events from Go and hands them on.
- **The list of licenses makes itself.** `scripts/licenses.mjs` finds the Go packages in
  the program and the npm packages that esbuild really put in the pages, and the build
  fails when one has no license. `build-studio.mjs` writes them to
  `apps/studio/backend/web/licenses.json` for the About box, and `studio:release` puts them
  beside each program.
- **New words from outside change only what is different in the editor** (`changes.ts`),
  so the cursor stays where it was after Format, and Undo takes them back.

## What was tried

On 2026-12-31, on Linux (X11, WebKitGTK 6.0, under `xvfb-run`), in throwaway code
outside the repo:

- A Glaze window served from `app://studio/` with the policy in this plan, running
  a bundle of React 19, `@splatlabsgames/ui` 0.1.4, FontAwesome and CodeMirror 6.
  Everything drew correctly: the header, buttons, tree, tabs with a dot, the editor
  with line numbers, and Nunito. The policy blocked an inline script, an outside
  image and an outside `fetch`. CodeMirror's `<style>` was allowed by the nonce.
- A second Glaze web view in the same process, with the same scheme handler and its
  own bound function, opened from a bound function of the first through `Dispatch`.
  Destroying it left the first window running and answering.
- `Snapshot()` of a window gives a PNG, which is one way to look at a window in a
  hand check.
- The bundle: esbuild 0.28.2, 0.2 seconds, 583 KB of JavaScript, 47 KB of CSS, 39 KB
  of font. `planFolder` alone bundles to 25 KB and works in plain JavaScript.
- The starter game and the new-script texts, with `splat` 0.10.0: check, format
  check, run and test all pass.

Then not tried: anything on a Mac or on Windows; the Mac menu. (The folder
dialog, a child process under Studio and `splat run --json` have since been built and
tried on Linux, and so has coloring.)
