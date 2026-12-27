# Changelog

All notable changes to this plugin. Versions follow [Semantic Versioning](https://semver.org).

## 0.6.0 — slides, books, films and videos, and boards in phone apps

Ask for a presentation and get slides you can present. Ask for study notes and get a book you can page through. And
boards now show inside the Hermes app on a phone.

### Slides to present

- **New block: `story`.** Ask for slides, a deck or a presentation and get up to twelve slides, right in the reply.
  Swipe them, or press **Present** to fill the whole screen. The arrow keys and a clicker work, and "Play" moves the
  slides on by itself.
- **Each slide is laid out for what it says:** a title, one big number, points shown one at a time, a comparison, or a
  chart, table, drawing, film or video. Charts draw themselves in as the slide arrives.
- **Four themes:** `plain`, `ink` (dark), `paper` (a serif on cream) and `signal` (bold blue). The model picks one and
  the "Theme" button changes it; the board remembers.
- The last slide can carry a button that sends a message. Asked for a .pptx, PowerPoint or Keynote file, the model still
  makes a file.

### Notes as a book

- **New block: `notes`.** Study notes, a guide or a story, set as a book: a cover, a contents list, chapters, a rule to
  remember, and figures between the paragraphs. Pages turn like paper, with a quiet rustle.
- **Looks:** newspaper, magazine, a cloth book in four colours, or plain. The reader changes it with a tap, and the next
  note starts in the look they picked last.
- On a wide board two pages lie side by side; on a phone there is one.

### Films, drawings and videos

- **New block: `motion`.** Numbers that change over time, played like a film: bars that race, bubbles that move, lines
  that draw themselves, a donut that changes and a bar that builds up. It has a play button and a slider for the time.
- **New block: `drawing`.** A picture the model draws itself, which may move, for things no other block can show. No
  script in it can run, and it loads nothing from elsewhere.
- **New block: `video`.** A YouTube or Vimeo video, or an .mp4 or .webm file, plays in the reply, on a slide or in a
  note. The player loads only when you press play. Links are checked first, and a made-up one goes back to the model.
- With reduced motion switched on, nothing starts by itself.
- **Seven more ready-made prompts under the ✦ button**, fifteen in all: "Presentation", "Notes like a book", "Draw it
  for me", "Watch it change", "Learn from a video", "Help me decide" and "Numbers check-up". Slides, books, films,
  drawings, videos, option cards and the new charts have their own shapes in the sketch, for your saved prompts too.

### Boards in phone apps

- **The Hermes app and Conduit's phone app show boards in the chat** (#4). Each board is a page inside the message:
  charts, sliders, tabs, slides and buttons work. It builds on the board pages by @phild4747 (#132). Tested on iPhone;
  Android is not tested yet. Conduit needs Hermes 1.1.1 or newer.
- **What it writes:** the page is saved in the chat's own folder, under `genui-boards/` (about 390 KB each, the newest
  500 kept, left out of git). It holds the board's data. Deleting it only empties the card in the old reply.
- Not there yet: ticks and form answers are not saved in a phone app, and videos don't play. A board made for Desktop
  is still a raw line when that chat is opened in a phone app later.

### Options to weigh

- **Option cards.** A `tiles` item can carry the figure to compare by (`value`, `value_label`), up to three `facts`, a
  `badge` ("Cheapest") and `pick: true` on the one the agent recommends. A tap opens its details. On a phone the cards
  sit in one row to swipe.
- **Details open as a sheet on a phone.** Every ⓘ rises from the bottom over the chat: drag it down, tap outside, or
  press ✕ to close it. Wider windows keep the panel beside the ⓘ.
- **Changed:** a tile's `value` of 14 characters or fewer is now its large figure, so a board that used a short `value`
  as a subtitle redraws as option cards. A longer one still reads as the subtitle.

### Better boards

- **Blocks keep their look in Hermes Desktop's new reply styles.** The app's rules for headings, lists, tables and links
  had started to outweigh the plugin's own.
- **Tabs keep your place by the tab's name** when a board refreshes, or its tabs are reordered or one is removed (#161).
- Three or four headline numbers stand in complete rows, so none is left alone on a line (#156).
- A figure under 10 keeps a second decimal (1.03, not 1), so figures that differ look different.
- A timeline's time may be 14 characters ("First quarter"), and a long word stays on one line.
- The ⓘ of the last item in a board's first row stands beside the Expand and Export buttons, not under them.

### Fixes

- **A table's `bar` column drew every bar the same length.** Each is now its share of the column's scale.
- **The big number over a bar chart of named things** (people, costs, cities) was the last bar's, with no name. It is now
  the tallest bar's, with its name beside it. Dates still show the latest.
- **The ✦ list in dark mode:** with the classic Hermes look, a prompt's blanks were white with unreadable labels.
- With Advanced rendering off, asking for a widget beside other blocks no longer makes the model think all drawing is off.
- A headline tile shows a year before 1800 as a year when its label says so ("First drafted 1796").
- `layers`: the guide says the bottom layer comes first; the Earth came out upside down.

### For developers

- `evals/run.py --repeat 5` runs each prompt several times and shows how many passed (#149).
- The menu the model reads on every message is about 430 characters longer, for the five new blocks.
- Hosts can set the `detailSheet: false` render capability to keep details in place.

### Known issues

- On Hermes 1.1.1, boards stay empty in the Webapp in any profile other than the default one. It is a Hermes bug
  ([hermes-agent#174894](https://github.com/NousResearch/hermes-agent/issues/174894)), already fixed there for its next
  release.
- A model can still write a made-up board tag instead of drawing (see 0.4.0). The written answer arrives; the board
  doesn't.

### Thanks

- **@leosgarza** for tabs that keep your place.
- **@nikolaybobrovskiy** for headline numbers in complete rows.
- **@davidcelekli** for repeated runs in the evals.
- **@phild4747** for the board pages that phone apps now show.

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
