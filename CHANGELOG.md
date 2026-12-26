# Changelog

All notable changes to this plugin. Versions follow [Semantic Versioning](https://semver.org).

## Unreleased

### Boards in phone apps

- **The Hermes app and Conduit's phone app show boards in the chat** (#4). Each board comes as one self-contained page
  inside the message: charts, sliders, tabs, slides and buttons work. It is the standalone page from #132 by
  @phild4747, opened by Hermes' own `::preview` line. Tested on iPhone; Android is not tested yet.
- The page is sized for a phone, stands at its full height at once, and the board's text is no longer repeated.
- A result that arrives later, from a background job, goes to the app the chat was last used from.
- **What it writes:** the page is saved in the chat's own folder, under `genui-boards/` (about 390 KB each, the newest
  500 kept, left out of git). It holds the board's data. Deleting it only empties the card in the old reply.
- Not there yet: ticks and form answers are not saved in a phone app, and videos don't play. A board made for Desktop
  is still a raw line when that chat is opened on the phone later.

### Boards open and stay put

- **Tabs keep your place by the tab's name.** When a board refreshes, or its tabs are reordered or one is removed, you
  stay on the tab you were reading, found by its name and not by its position. Tabs with the same name are told apart
  by their order. A tab that is gone falls back to the first. A pick saved by an earlier version is a number: it still
  opens that tab, and from then on follows the name.

### Videos

- **New block: `video`.** A YouTube or Vimeo video, or an .mp4 or .webm file, plays where it stands: in the reply, on a
  slide (full screen too) and in a note. It shows a cover with a play button; the player loads only when it is pressed.
- **It stops when you leave it**: the slide changes, the page turns, or "Stop" is pressed. A presentation that plays by
  itself waits for the video. After you start a video the arrow keys and a clicker still turn the slide.
- **Links are checked before a board is drawn or kept** (the first twelve on it). YouTube or Vimeo is asked whether the video is there and may be played
  on another page. A made-up link is sent back to the model, which is also told what a real one is called.
- A Vimeo video's cover is sharp on the full screen too.
- While presenting, a click in the site's player no longer takes the keys along: a clicker still turns the slide.
- When a site's player does not load, the line under it says so after ten seconds and leads to the video on the site.
- In Hermes Desktop, YouTube plays through the small page the app keeps for it; an older Desktop opens YouTube instead.
  Standalone board pages play no videos and say so. In plain text a video is a link.
- With it come two repairs seen in Hermes itself: on the full screen a clicker's Page Down and the space bar move the
  slides (Hermes took both for the chat), and the title of a Paper story and of a note's cover stands in the middle.

### Hermes Desktop's new look

- **Blocks keep their own look in a reply.** The app's new styles for headings, lists, tables and links outweighed ours:
  a slide's title was as small as the chat's text, a briefing's greeting dark on blue, card titles and tags moved. Every
  rule of the plugin now goes before the app's (`web/src/styles/aboveHost.ts`).

### Figures

- A figure under 10 keeps a second decimal (1.03, not 1), so figures that differ look different.
- Three or four headline numbers stand in complete rows, so none is left alone on a line
  ([#156](https://github.com/sagarmainkar/hermes-genui/pull/156), by Nikolay Bobrovskiy). In a book, four stand two and two.
- The ⓘ of the last item in a board's first row stands left of the Expand and Export buttons, not under them.

### Books and slides on a small page

- In a book, a timeline longer than a page runs on to the next page; it used to scroll inside one.
- On a phone's slide, flash cards stand two to a row.
- Asked for a green, blue or plum cloth book, the model now knows those covers.

### Presentations

- **A story is laid out like a presentation.** Each slide takes the layout its content asks for: a title slide, a
  section break, one big number, points, a comparison, or a chart, table, drawing or film beside or under its words.
  Type and pictures are sized from the slide, so they fill a card, a phone or a projector alike.
- **The opening slide is made from the story's title** and a line under it (`by`: who, when).
- **Four themes**: `plain`, `ink` (dark), `paper` (a serif on cream) and `signal` (solid blue openings). The model picks
  one for the talk; a "Theme" button changes it, and the board remembers.
- **`points`**: up to six short lines, shown one per press when presenting, and all at once in the reply.
- **"Present" fills the whole screen**, not only the window, where the browser allows it. A clicker's keys work (Page
  Up and Down, Space, Enter, Home, End); a tap goes on, and one on the left third goes back.
- Slides arrive in steps: the title, its words, then the picture, and a chart draws itself in.
- **The model picks what each slide shows by itself.** The guide says which block fits what a slide says, and a request
  for a "presentation", "deck" or "ppt" now brings slides. A .pptx, PowerPoint or Keynote file is still made as a file.
- A story holds up to twelve slides.
- Presenting, the bars and the pointer go away after a moment and only the slide is left; moving the mouse brings them
  back. A chart opened over a slide, or a hidden page, holds "Play".
- A block's details (its ⓘ) open over the slide while presenting.
- A clicker's keys go on working after a press on an empty corner of the screen.
- Blocks fit a slide: long timelines take two columns, a flow runs across, a calculator stands beside its chart, and a
  block's own title is a quiet label. What still does not fit a phone scrolls, with a fade at its foot.
- A drawing takes the new text colour when the colour round it changes (a slide's theme, a dark slide before a light
  one). Its lines could stay white on a light slide.
- A timeline's time may be 14 characters ("First quarter").
- More than four flash cards stand in rows under a slide's words, and a timeline of more than twelve stops takes three
  columns, so both fit the screen.

### Fixes

- **A table's `bar` column drew every bar the same length.** Each is now its share of the column's scale (`max`, or the largest value).
- **The big number over a bar chart of named things** (people, costs, cities) was the last bar's, with no name. It is now
  the tallest bar's, with its name beside it. Months, quarters, years,
  weekdays and times of day still show the latest.
- **With Advanced rendering off, asking for a widget beside other blocks** answered only that the setting is off, and the
  model took all drawing to be off. The other blocks' fields now come too.
- **Drawings show on standalone board pages.** The page's own rules refused every one, so only a note stood there.
- `layers`: the guide says the bottom layer comes first; the Earth came out upside down.
- A timeline's time that is a long word ("Afternoon") stays on one line.
- A picture on a note's cover must come from `find_photos` or `image_generate`, as every other picture must.
- A headline tile shows a year before 1800 as a year when its label says so ("First drafted 1796").

### Books that show as much as they tell

- Tables wrap, flash cards stand two to a row and a flow is set closer in a book, so a page doesn't hide part of them.
- Chapter titles written with their own number don't show it twice, and a mark written as code (`&ldquo;`) is the mark.
- **A note's chapter holds up to three figures** (it was one), set between its paragraphs. The guide asks for one in
  most chapters and says which block shows what: a race for a ranking over time, bubbles for several measures, a
  timeline for dates.
- **A `motion` in a note gets a page of its own**, as a photo does, and plays when the reader turns to it.
- **Figures look printed.** In a newspaper, a cloth book or a magazine they lie on the paper between rules, with the
  look's title face and inks, by day and by night. A plain note keeps its cards.
- On a wide card a magazine's chapter band reaches the top of its own page (another chapter's colour showed there).

### Looks for a note

- **`notes` can be printed as a newspaper, a cloth-bound book (four colours), a magazine or plain.** The words are the
  same in each. A "Look" button under the note changes it at once, in the same chapter, and the board remembers it.
- A new note starts as a newspaper, or in the look the reader picked last. A note drawn before this stays plain until
  its reader changes it. Asked for one ("book notes as a newspaper"), the model names it in `look`.
- Asking `block_guide` for "newspaper", "magazine" or "cloth" brings the note's own guide, so a model that takes a look
  for a block still finds its way.
- A drawing on a note's cover is as wide as the page (it had shrunk to a dot).
- A host can bring a reader back to their page: `Notes` takes `startPage` and tells each page turned to with `onPage`.
- The sound of a turned page can be heard on a phone: it was far too faint, and it stayed silent for good once the app
  had been in the background.

### The note is a book

- **`notes` opens on a cover**: the title, a line under it (`by`) and one picture (`cover`: an image or a drawing).
- Each section starts on a page of its own. A figure that is a picture (`image`) gets a whole page after its
  chapter's text; a drawing, a chart or a table stays in the text.
- A turned page makes a short, quiet rustle.

### Numbers that play, and drawings

- **New block: `motion`.** Several items measured at several points in time, played like a film, with a play button
  and a slider for the time (arrow keys step a frame). The model gives the items and one frame of numbers per point
  in time; the plugin draws it and moves it between frames.
  - `kind: "race"`: bars that grow and change places as one overtakes another.
  - `kind: "bubbles"`: bubbles on two axes that move and grow (a third number is the bubble's size; the x axis may
    be a log one). A tap on a bubble follows it: the others step back, its path is drawn and its numbers are written.
  - It plays once when it first comes into view, and inside a story when its slide arrives. With less motion asked
    for it does not start itself and steps frame to frame.
- **New block: `drawing`.** The model's own SVG, which may move (SMIL or CSS animation), for a picture no other
  block draws. It is shown as an image, so a browser runs no script in it and loads nothing for it; before that the
  plugin refuses scripts, event handlers, `<image>`, `<foreignObject>` and anything that points outside the drawing,
  and the page cleans it once more. Lines and words in `currentColor` take the page's text colour in light and dark.
  The page beside the chat allows no such image, so there a drawing shows its caption and a plain note.
- Both can sit on a story's slide.
- **Present a story full screen.** "Present" under a story opens it over the whole screen, on the slide it was on:
  larger type, swipe or the arrow keys, and "Play" moves it on by itself (each slide stays long enough to read, a
  film long enough to play; the thin line on top fills as the time runs). Escape or the cross closes it and the card
  goes to the slide it was left on. The count and "Present" now show under a story on a phone too.
- A slide of words only is a title slide: its title large in the middle, a short rule, its words under it (it was a
  grey panel with the title on it).
- Two more starters under the ✦ button: "Presentation" (a story with charts, a race that plays and a drawing) and
  "Draw it for me".
- An ask to draw a picture ("draw me how a lever works") is reminded to use the drawing block; without it a recipe's
  boxes and arrows were drawn instead.
- The charts that play take a finger: a tap on a stacked bar (anywhere in its column) writes that bar's numbers on
  a card; a tap on a donut's slice picks it, and the ring's middle reads its value and name; a tap on a line
  chart's plot puts the film at that time. The names above a film, its play button and its slider are larger to
  the touch. A film the reader has touched no longer starts over by itself a moment after it comes into view.
- A new block, `notes`: study notes set like a book, a page at a time. The cover holds the title, an opening
  paragraph with a large first letter and the contents (a tap turns to a section). Then numbered sections of prose
  in a serif face, a rule to remember in a quiet box, and one figure a section (another block: a drawing, a chart,
  a table) inside the text. The text flows from page to page by itself, and a page turns as paper does: its corner
  lifts and the sheet folds over along a crease, its back to the reader, following the finger that swipes it, or by
  itself for the arrows and the arrow keys. A page is one column in a narrow card; where there is room the card
  opens as two pages, and the right-hand one folds over onto the left, the next page on its back. The fold is flat
  geometry, so every browser draws the same turn. With reduced motion a page changes at once.
  Its prose takes `**bold**` and `*italic*`. A ✦ starter, "Notes like a book", and a reminder when a message asks
  for study notes (never for notes of a call or a meeting). The menu's cap goes from 3550 to 3650 characters for
  its one line.
- `motion` has two more kinds: `donut` (the slices change with each item's share; the time and the total stand in
  the middle) and `stack` (one stacked bar per frame, built up through time, so the parts and the total both show).
- On a story's slide, a kpi's number counts up to its figure when the slide arrives. While a story plays, the rows
  of a list on the slide arrive one at a time, as points do in a presentation.
- `motion` has a third kind, `lines`: a line chart that plays. Each line draws itself through time with the same play
  button and slider, a dot at its head, and its value of the moment beside its name; a tap on a name brings its line
  forward. One line is enough, values may go below zero, and a missing reading leaves a gap, never a line across it.
- Full screen, Escape closes what lies on top first (a chart's detail, a photo), not the presentation under it; a
  checklist or form used on the full screen shows the same on the card afterwards; a key a block on a slide used
  itself (a chart stepping to its next bar) no longer also changes the slide.
- Fixes from review: a drawing written without `xmlns` now shows (the page adds it); a story's slides are checked
  even beside a stray `children` list; a story can no longer sit inside a story through a row; the arrow keys stay
  with a field on a slide; a viewBox must be four numbers with a width and a height.
- The menu the model reads on every message grew by two lines (to about 3530 characters).

### A story to swipe

- **New block: `story`.** Three to eight slides, one idea each, swiped left and right (arrow keys and two arrows
  with a mouse). A thin line on top shows where you are; a tap on a piece of it goes there.
- **A slide can hold other blocks.** `children`: one or two blocks (a chart, photos, a table, kpis, a timeline, a
  quote ...) under the slide's title and words, as on a presentation slide. A story that holds blocks is given more
  room (up to 720px). Anything but another story or tabs.
- **Transitions, as in a presentation.** `transition: "fade"` or `"zoom"`: the slides stay in place and one gives
  way to the next as you swipe (the old one is gone before the next comes). Left out, slides move sideways.
- **Each slide has one picture that moves when the slide arrives**, and plays again when you come back to it. The
  model only picks the kind and gives its numbers or words; the plugin draws and moves it:
  - `figure`: one number that counts up, with what it measures.
  - `bars`: two to six bars that grow one after another, one of them marked.
  - `line`: a trend that draws itself, with a marked point that lands as the line reaches it.
  - `flow`: three to five stops that light one after another as a dot travels along them.
  - `photo`: a photo that drifts closer, very slowly (only URLs a tool returned, as for every photo).
  - `icon`: one large line icon that draws itself.
  - no kind: the slide's title, large.
- The last slide may carry a button that sends a message. With less motion asked for, every picture shows its last
  frame at once. In apps that can't draw, a story reads as a numbered list with each picture in words.
- The story's root carries `data-at`, the slide it rests on, so a host can follow it (to make a sound as it settles).
- The menu every message carries grows by one line (95 characters); its cap in the tests moves from 3,250 to 3,350.

### Options to weigh, and details as a sheet on a phone

- **Option cards.** A `tiles` item can now say what an option is worth weighing by: `value` (the one figure to
  compare by, up to 14 characters, drawn large), `value_label` under it, up to three `facts` (`{label, value}`), a
  `badge` ("Cheapest"), and `pick: true` on the one the agent recommends. A block with any of these draws every tile
  as an option card. Plain cover tiles are unchanged. These fields never get a board refused: a blank is no field,
  and the first three whole facts and the first pick are the ones kept.
- **Tap a card to look inside.** An option card with `info` opens its details on a tap anywhere on it, and its
  `ask` / `run` becomes the details' main button (left out when the details already hold a button that sends or
  reads the same). A card without `info` sends or fills on a tap, as tiles do.
- **A row to swipe.** On a phone, two or more option cards sit in one row that swipes sideways and snaps card by
  card, with dots under it. On a wider window they are a grid.
- **Details open as a sheet on a phone.** In a window up to 640px wide, every block's details (any ⓘ, and an option
  card) rise from the bottom as a sheet over the chat: drag it down, tap outside, ✕ or Esc closes it. Wider windows
  keep the panel beside the ⓘ. Hosts whose board sits in a frame as tall as the board (a board page) keep details
  in place: they set the `detailSheet: false` render capability.
- **Changed:** a short `value` on a tile (14 characters or fewer) is now its figure. Until now any `value` was read
  as subtitle words, so a board that gave tiles a short `value` redraws as option cards. A longer `value` still
  reads as the subtitle.
- The plain-text version says each option's badge, figure and facts on its line.

## 0.5.0 — details behind every item, and many more charts

A board stays a clean summary, and everything else waits one tap away. Most of the chart work and many of the fixes
came from contributors. Thank you, all of you (see the end).

### Details behind an ⓘ

- **Tap ⓘ for more.** A list row, timeline stop, table row, card, tile, task, checklist item, up-next item, calendar
  event, KPI or photo can carry `info`: a few blocks (photos, a line, a facts table, a chart, links, buttons) behind
  a small ⓘ. A block can carry them in its corner too. On a wide board they open in a panel beside the ⓘ; on a phone,
  or where the panel won't fit, they open in place under the item. Esc closes them, a photo opened from them first.
- **Details on chart points** (`point_info`): up to 12 points of a chart, or every tile of a 12-sector treemap, can
  open their own chart and facts. The hover card says "Tap for details" where a point has them; on a chart with
  details for some points, the others offer "Ask about this point".
- **New blocks for details:** `calendar_add` (an Add to calendar button with a real .ics file), `person` and `quote`.
- The plain-text version lists each item's details on an indented line under it.

### Charts you can open

- **Tap any bar, point, slice or row** (#81) and a card opens for exactly that one: its label, every series's full
  value, its share or place where that means something, and the source. From the keyboard: arrows to pick, Enter to
  open, Esc to close.
- **"Ask about this point"** (#118) sits in that card and names the records behind the point, so the question reaches
  the chat complete.
- **Nine more chart kinds** (#106): gauge, bullet, funnel, pareto, radar, control, bubble, box and treemap. They share
  the hover card, keyboard, details and export of the other charts. A control chart marks an unusual reading even
  when it has only a few (#148).

### Prompt ideas: the ✦ button

- **✦ in the message box** opens a list in two tabs: **Recipes** and **My prompts** (ones you pasted and saved, the
  same on every device). **Use prompt** puts the text in the message box; it never sends. "Show ✦ prompt ideas in the
  message box", beside the plugin's other settings in Settings → Plugins → hermes-genui, turns the button off or on.
- **Recipes:** eight whole-board prompts, one per use case (Trip planner, Stock deep-dive, Compare & pick, My week,
  Learn a topic, Loan what-if, Habit tracker, Research report), each with ⓘ details and suggestion buttons.
- **Preview:** on a wide window the list has two panes: hover a row (or use ↑↓) and its preview shows beside it, with
  a small sketch of the board (hover a part for its name) and the full prompt folded. ↵ or a double-click uses it. On
  a phone, a tap opens the prompt's own screen, with Use prompt at the bottom.
- **Fields:** the parts to change, in [brackets], become small labelled fields (Place: Mussoorie, Days: 3); Use
  prompt fills them in. Your own prompts get the same view: the first line is the title, the blocks they mention are
  sketched. **Save a copy** puts a recipe, with your values, in My prompts to change it.

### Colours and cards

- **Boards take their colours from your Hermes theme** (#97), built in or installed: accent, text, lines, cards, and
  good and bad. Chart series keep their own set of eight, chosen so neighbouring lines stay easy to tell apart.
- **cards** can do more (#88): a card across the full row, up to three tags, a small ring, a "stale" mark, a second
  action, a tiny trend line beside a number, three columns, and named shelves. A donut can carry your words in its
  centre and keep one slice lit.
- Cards keep their styles to themselves and no longer spill out of a narrow space (#111).

### Type inside a reply

- **Boards grow with the chat's text size in Hermes Desktop.** Turn the text size up and a board grows with the reply
  around it, as one piece: headings, tables, captions, line spacing and a horizontal bar chart's bars, plus the drawing
  note, the living row and the send note around the board. At 100% and below, compact density included, a board keeps
  the sizes it always drew; outside Desktop nothing changes.
- **Tables and paragraphs keep their own sizes inside a reply.** Desktop's prose rules used to set a table's cells to
  its smaller tool size (a table bigger than its heading at 150%) and flatten a block's own paragraph and tag sizes.
- **The send note and tables in row details keep their sizes too.** The note a tap leaves under a board took the
  reply's paragraph size and spacing, and a plain table opened in a table row's details drew a little smaller.
- **Long table cells show in full** (#143). A cell used to stop at 120 characters, often mid-word and with no sign that
  text was missing. It now keeps up to 500 characters and wraps; anything longer is cut between words and ends in "…".
- **Long sentences and links wrap in a structured table** (#135) instead of pushing it far past the chat.

### On a phone

- A ranked list with bars keeps its names readable: in a narrow list the bars step aside.
- A structured table wider than the chat scrolls sideways inside its card instead of losing its last columns.
- A table whose headers are all blank draws no empty header row.
- A table's pinned column stays solid while the rest slides under it, and a tap on a chart's column opens its details
  (#120).

### Personal assistant

- **A reply owed closes once you've answered** (#47). With a real mail source, the assistant's check now also reads
  the mail you sent since its last run, and closes a "reply owed" item when your answer is in the same thread.
  Before, it read only new incoming mail, so you had to close those items yourself. The sample mailbox shows it
  too: in its second act your reply to Mom goes out, and her "reply owed" closes.
- **The sample mailbox's second act arrives all at once.** Its mail used to trickle in over 12 seconds, so the check
  you run straight after missed the late fee, the promo and your reply to Mom until the next check, half an hour on.

### Fahrenheit on the Today page

- **Temperature unit** is a plugin setting, `temperature_unit` (`celsius`, the default, or `fahrenheit`), in Settings →
  Plugins → hermes-genui or `plugins.entries.hermes-genui.settings.temperature_unit` in `config.yaml`. The Today
  page's weather and its sky band follow it on the next refresh; each unit is cached apart, so a switch never shows
  the old unit's numbers.

### Boards in wide spaces

- A board on its own page or in a wide pane can fill that space and resize with it. Boards in chat keep their
  reading width. Hosts opt in with `data-hb-fill`; individual block size limits are unchanged.

### Boards in other apps

- **A board as a page of its own** (#132). An app built on Hermes can fetch a stored board as one self-contained page
  and show it: the same drawing, details and controls, nothing loaded from elsewhere, photos hidden unless the app asks
  for them. The page answers only a signed-in client, for its own profile.

### Experimental: small interactive widgets

- **Advanced rendering** (#67, #68) lets the model build a small card of its own from inputs, sums, conditions and
  repeats, such as a tip splitter. It is **off** unless you turn it on in Settings → Plugins → hermes-genui. A model's
  first widget is checked before it draws; if the check fails, you get text.

### Fixes

- **The plugin loads on Python 3.11** (#147), the oldest Python Hermes runs on. One line needed 3.12, so boards didn't
  draw there.
- **A board draws as soon as its tag arrives** (#112), not when the whole reply is finished.
- **A button sends to the chat that shows its board** (#98). With two chats side by side, a tap could land in the other
  one. If that chat isn't open, nothing is sent and the board says so.
- **Links in a board open in Hermes Desktop**, and a swipe that starts over a sideways strip scrolls the chat (#109).
- **A board asks for its data from the chat it belongs to** (#127), so on a Hermes that supports it, a chat from another
  machine or profile keeps its boards. Hermes Desktop's side of this (hermes-agent#166457) isn't merged yet.
- **Two saves at the same moment can't mix** (#119): each writes its own temporary file first.
- A donut's centre and highlight are said once in the text version (#108).

### Known issues

- A model can still write a made-up board tag instead of drawing (see 0.4.0). The written answer arrives; the board
  doesn't.

### Thanks

- **@leosgarza** for the tap cards, the nine chart kinds, the card additions, "Ask about this point", boards that draw
  as they arrive, and boards that fill a wide space.
- **@phild4747** for board pages in other apps, cards that behave in narrow spaces, and safe saves.
- **@apoapostolov** for the widget block and its switch.
- **@pedroberaldo87** for type that follows the chat's text size, and for the report and review behind wrapping tables.
- **@boraunlu** for wrapping tables.
- **@ebreen** for boards that follow their own chat.
- **@dudicslevente** for links and swipes on Desktop.
- **@Automata-intelligentsia** for Fahrenheit.
- **@davidcelekli** for finding, and working out, how a control chart should mark an unusual reading.

And thank you to everyone who reported an issue, among them @ruben2000de (#97, #98) and @Akuyumu (#143).

## 0.4.1 — readable answers in the Hermes app

- **The Hermes app for iPhone and Android gets text instead of a raw `::blocks` line** (#4). The app's chats look
  like Desktop's to the plugin, so it drew boards the app can't show. The app labels each message as sent from a
  phone app; the plugin now reads that label and treats the message like Telegram's: the model writes Markdown
  (tables for comparisons), and a board in the reply arrives as its text version. Desktop, the Webapp and other clients draw as before. For boards on a
  phone, open the Webapp in the phone's browser.
- **The Unsplash setting says which key to paste**: the Access Key, not the Secret Key (#123).

## 0.4.0 — boards you keep working on

The biggest release so far, and most of it was built by contributors. Thank you, all of you (see the end).

### A board you can keep working on

- **Ask for a change and the board updates in place** (#55): "add Medicines to that checklist", "put the chart on
  top". The same board keeps drawing, now in its latest version, and earlier versions stay one click away. Boards
  can link to each other, too.
- **Your own answers stay.** Ticks, sent forms, sliders, tabs and drafts belong to the board, so they survive
  changes to the rest of the board and every reopen. Editing a checklist's own items still starts its ticks afresh.
  A board reopened after a save picks up the ticks saved since (#91).
- **Place a block left, center or right** (#54), one block at a time or the whole board at once. A board that asks
  for nothing draws exactly as before.
- **Kept sidebar pages that refresh themselves show a Live badge** (#71).

### Read it bigger, take it with you

- **Full screen** (#72): an expand control on every board opens it across the whole window. Escape or the close
  button brings you back. Every block keeps its own height there, so a long table or a tall chart scrolls instead of
  being squeezed (#92).
- **Export** (#75): save a chart as a PNG, a table as a CSV, or the whole board as Markdown or JSON. You always get
  the version on screen. The export buttons step aside in full screen.

### Keep the conversation going

- **Follow-up suggestions** (#74): a board can carry one to four tappable prompts under it. One tap sends it, and the
  board tells you where it went: sent, waiting in the message box, or blocked.
- **Tick table rows, then send them** (#77): `interactive: true` on a structured table adds a tick to each row and
  one button. The ticked rows go to the chat as one message, with the column names, so the model knows what each
  value means. Ticks follow the rows through search and paging.
- **Buttons can't run commands.** A button's message that starts with `/`, `!` or `@`, or carries an `@file:`-style
  reference, is refused, because Hermes would act on it before the model saw it. That now holds even when an
  invisible character is hidden in front of the command (#95).

### A lighter guide for the model

- **The model reads a short menu instead of every block's fields** (#49). The `show_blocks` description is now one
  line per block on what it's for, and a new tool, `block_guide`, returns the fields and an example only for the
  blocks the model is about to draw. A new field costs nothing until its block is used.
- **Measured on the eval prompts** (boards that reached the reply, out of 34): Gemma 4 31B 17 → 28, Qwen3.6 35B 32 →
  30–31 (within run-to-run noise), DeepSeek V4.1 Flash 34 → 34. Prompt tokens per request dropped from about 11,500
  to 6,000.
- **Three judgment lines head the menu** (#58): lead with the answer, a plain board is a fine answer, and never
  decorate just to decorate.
- **A refused board says how to fix it** (#48), with the refused blocks' fields and example, so the model can fix
  them in the same turn.
- **Smaller models finish more often.** A drawn board's answer says not to draw it again, `block_guide` ends with the
  next step, and a reply that lost its board's tag gets it back.
- **An eval set and runner** (#43, #46) score how well a model uses the blocks; see `evals/README.md`.
- `HERMES_GENUI_GUIDE=full` brings back the old full guide, as a fallback for this release.

### New in the blocks

- **chart:** a caveat line, axis names, stepped lines, sorted bars and a height (#29); scatter and waterfall (#34);
  histogram and range (#35).
- **table:** typed columns (number, currency, percent, date, badge, link, bar, sources), a search box, ten-row pages
  and totals (#41).
- **kpis:** give the previous value and the change is worked out for you (#31).
- **list:** a scaled bar beside a numeric row (#30).
- **progress:** rings, gauges, threshold bands and segments (#33).
- **checklist:** item states (active, blocked, skipped), an owner and a note (#32); a compact phase strip and source
  ids (#40).
- **source:** a numbered list of sources, each with its kind, date and note (#38).
- **images:** pictures from Hermes's own image tools can be drawn, and four or more photos open as a gallery grid
  (#20).
- **`null` means unknown, never zero** (#36): a missing value shows as missing ("no data", or a dash in a table) instead of a made-up 0.

### Recipes

- Explanations and comparisons are routed better, and a comparison shows its key tradeoffs up front (#56).
- Comparing architectures draws the flows side by side with the blocks that already exist (#90).
- The stock dashboard leads with its verdict (#57).

### Fixes

- **Boards no longer arrive empty on local llama.cpp models** (#93). The item lists in `show_blocks` now say they
  are open objects, so a grammar-constrained server stops sending `[{}]` (#86).
- **A board shows even when its tag isn't on a line of its own.** Two boards' tags one under the other, or a tag
  right under a sentence, shared a paragraph and showed as text. Each tag now gets a paragraph of its own.
- **Photo and price boards get a forgotten tag back too.** Boards drawn by `find_photos` and `market_history`
  join the safety net that puts back a tag the reply left out.
- **Gemma and other small models draw instead of writing a made-up tag** (#44). On the eval prompts, Gemma 4 12B went
  from 11 to 20 of 34, and from 20 made-up tags to none.
- **One broken block no longer blanks the whole board** (#45). It becomes a one-line note and the rest still draws.
- A stray or unloadable board tag draws nothing, instead of a note that never goes away (#16).
- The mouse wheel scrolls past a short table instead of getting stuck on it (#19).
- The checklist bar and the steps dot move smoothly, with one easing for everything that moves (#60, #61).
- Text files check out with LF line endings on every OS (#69), and the test suite passes on Windows (#84).
- The README says the Webapp works on phones now, and points dashboard and phone-app users to it (#85).

### Known issues

- **A model sometimes writes a made-up board tag instead of drawing.** Seen with GLM-5.3 Flash: after a refusal, or
  without trying at all, it wrote a tag of its own (`::blocks{"id":"pack-goa-wkd"}`) and called no tool, so the
  board it mentions doesn't appear. Its written answer still arrives. A safety net for this is planned for 0.5.

### Thanks

- **@apoapostolov** for the chart, table, kpis, list, progress, checklist and source fields, the image tools, the
  interactive table, the motion fixes, the eval prompts, and for helping shape the new guide.
- **@leosgarza** for Living Boards, placement, the Live badge, full screen, follow-up suggestions, export, the stray
  tag fix, and the judgment lines.
- **@phild4747** for the explain and compare recipes, architecture comparisons, and the saved-ticks fix.

And thank you to everyone who reported an issue, among them @GeorgeChaparov (#86).

## 0.3.1 — asks before touching your scheduled jobs

From the Hermes plugin-catalog review of 0.3.0.

- **A deleted assistant job stays deleted** unless you say otherwise. When the 30-minute mail check or the ideas job
  is gone, the model now asks whether to turn it back on, instead of re-creating it. On yes it brings back every
  missing job (the ideas job too, when ideas are on); on no it stops the assistant, or just turns ideas off. A
  local-only profile isn't offered its real-mail check back.
- **A refresh schedule you changed is kept** until you answer: the model asks whether to keep it or make the dashboard
  Refresh-only, instead of resetting it.
- **"No scheduled jobs that send data to the model" is now a plugin setting**, `local_only` (Hermes Desktop's
  plugin settings, or `plugins.entries.hermes-genui.settings.local_only` in `config.yaml`), since `.env` is for
  secrets. The plugin no longer reads `HERMES_GENUI_LOCAL_ONLY` from `.env`: if you set it there, set the plugin
  setting instead. A setting that can't be read counts as on.
- **The setting now also stops jobs made before it was switched on.** A real-mail check reads nothing and ends, and
  a kept page keeps its last snapshot instead of refreshing. Before, it only refused new setups.

## 0.3.0 — Today, and dashboards you keep

### Today, kept by a personal assistant

- **A personal assistant you set up in one sentence** (*Set up my personal assistant*, *Build my Today page*). A
  scheduled Hermes job checks your mail and calendar every 30 minutes, through an MCP server with mail and calendar
  tools, or on a sample mailbox to try it out.
- **It keeps track.** Each check first reads what is already open, then opens, moves or closes items: bills,
  renewals, orders, events, replies owed, alerts. A close needs a reason and the mail that proves it (*Paid ·
  confirmation mail*), and changes nothing else about the item. Overdue, due today and due soon are worked out from
  the dates by the plugin, so a bill turns red at midnight without a check.
- **The Today page:** a band with the greeting, the weather and one sentence about the day; Up next cards with their
  state; a **Needs you / Handled** switch with a help button and Details on every item, and Reopen on what the
  assistant closed; and **Prepared for you**, photo ideas for a birthday, a guest or a trip.
- **Prepared ideas and pay links** come from a second job that searches the web and cannot read mail. A pay or
  renew link is kept only when it is on the site the bill came from. Optional, asked at setup.
- **A look-alike sender** asking for money or a login is flagged, gets no link and no ideas.
- **The sample mailbox** tells a two-act story (*Bring in the next sample mail*, *Reset the sample mailbox*), and
  costs no model calls while nothing new arrives.
- **Design my Today page:** one form for your name, city, prepared ideas, today's calendar, extra tabs and up to three
  sections from your MCP servers.
- The assistant never sends, pays, replies or deletes. Buttons on Today only fill the message box.

### Dashboards from your own data

- **Drawn in chat, kept in the sidebar.** Ask for a dashboard; it is drawn from your MCP servers and tools with a
  verdict, insights, tabs, charts and tables. **Keep in sidebar** (or *pin it to my sidebar*) makes that design a
  page.
- **Refresh** repeats exactly the tool calls that built the page and redraws the same layout, so unchanged data
  gives unchanged numbers. Only read-only calls are recorded. A page can refresh on a schedule you ask for.
- Briefs for executive, security and sales dashboards in `templates/`.

### Blocks and tools

- **New blocks:** `weather`, `upnext` and `calendar` (a day at a glance). Three more are drawn only on the Today
  page and are not offered to the model: `briefing`, `tracker`, `prepared`.
- `upnext` cards can carry a state (*Overdue · 1 day*) and a compact layout.
- Tiles may be plain facts with no action (#7). A tile's subtitle reads in up to three lines, cut between words,
  on a card that keeps its shape (#12).
- Checklist items may carry an `id`, so a tick follows the item.
- **New tools:** `dashboard` (Today's layout), `board_page` (kept pages), `assistant_setup`, `assistant_items`, and
  the jobs' own `assistant_open`, `assistant_inbox`, `assistant_calendar`, `assistant_report`, `assistant_ideas`.
- **New recipes:** `personal-assistant`, `today-designer`, `today-page`, `assistant-check`, `assistant-ideas`,
  `page-refresh`.
- The block description budget rises to 3,500 tokens.

### Where it works, and privacy

- **The Hermes Webapp** draws boards, Today and kept pages. The plugin has to be switched on in each browser and at
  each address; the README says how.
- **Not on iPhone or iPad yet:** the Hermes Webapp itself fails to render in every browser there
  (hermes-agent#148538), so nothing can be drawn. Safari on a Mac needs the README's one-line workaround.
- **`HERMES_GENUI_LOCAL_ONLY=1`** in a profile's `.env` turns off the real-mail assistant, prepared ideas and kept
  dashboards there, for profiles whose data must not go to a model on a schedule.
- The README lists what each new feature sends and stores.

### Fixes

- Boards drawn in one profile now load when their session is opened from another profile, and new board ids are
  unique across every profile on the machine (#6, #8).
- `market_history` builds its date labels without the glibc-only `%-d`, so 5-day to 3-month charts work on Windows
  (#1, #2).
- Docs: which surfaces draw boards, and the one that shows the raw tag (#3, #5, #9).

### Thanks

@apoapostolov (#1, #2), @Huy3ko (#3), @phild4747 (#7), @nubsors (#6), @zunami (#9) and @leosgarza (#10, #12).

## 0.2.0 — first public release

- **About 30 blocks:**
  - **charts:** line with gain/loss colouring, columns that turn sideways for rankings, donut, stacked, area, combo,
    heatmap;
  - **numbers and lists:** KPI cards with trend lines, sortable tables with mini bars;
  - **plans and media:** timelines, checklists that save ticks, photos, tiles, flash cards;
  - **interactive:** calculators with live charts, forms, buttons;
  - **explainers:** flow diagrams whose boxes hold what's in them and send packets as you step, step-by-step
    walkthroughs, simulations you play over time, and stacks drawn in light 3D;
  - **layouts:** columns, grid, tabs, sections, rows.
- **One shared hover card** on every chart, with keyboard support.
- **Short big numbers in the reader's own language:** 4.21B, 4,21 Mrd., ₹18.4L.
- **Recipes** for trips, comparisons, what-ifs, stock dashboards, dashboards, reports, learning, explainers and
  trackers. They install with the plugin and are read-only; a recipe builder saves your own.
- **`market_history`:** prices from Yahoo Finance, as a one-stock board or a comparison of up to 3.
- **`find_photos`:** photos from Wikimedia Commons, Openverse and page images from your web search, plus Unsplash,
  Pexels and Tavily with keys.
  - Fetches are https only and public addresses only, with redirects checked.
  - Recent searches are remembered.
  - A source that fails is rested for 10 minutes.
- **A text fallback** for Telegram, the CLI and other chat apps.
