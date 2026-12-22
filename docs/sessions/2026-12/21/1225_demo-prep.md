---
session_id: a28ef448-e55b-4410-aa89-a833f2aabb4a
title: Timeline demo prep, search picker, NPC links
date: 2026-12-21
started: 12:25
branch: main
area: campaign-tools
tags: [build, qa, campaign-tools, campaign-settings, visibility, migration, worldbuilding-demo, search-select, starting-points, organizations]
issues: [rework, presentation]
summary: Timeline rebuilt from QA (2d34e79); search picker, linked events in date order, NPC Links tab, org filter
turns: 23
stepped_in: true
last_uuid: ce7b8182-cdd0-4fe8-a3e2-add0075053b9
---

# Timeline demo prep, search picker, NPC links

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Event form: GM notes on create, an end description, a Month field (a day waits for a month).
- Timeline layout (`timelineLayout.js`): a long event holds its side with a bar and an end card; era breaks; events of exactly the same date share one dot, side by side, ordered by the GM with arrows (`PUT /timeline/order`).
- Cards show the whole description with its line breaks.
- An event's beginning and end are their own shareable sections (`start`, `end`); Player View cuts them too.
- Months have a description (players read it) and GM notes.
- Four migrations: 179942a65702, f236ceb5481f, 7b6296ea5560, 72c7762da20c. Live-checked as GM and player in a throwaway world. Shipped as 2d34e79.
- Second ship (`feature/searchable-link-picker`):
  - `SearchSelect`: one searchable picker replaces every long "link existing / add" dropdown (linked content, organizations, members, location events, four session cards, timeline NPC/location adders, NPC last known location); hint on a second line.
  - Linked events list in timeline order (`CreatableType.sort_key`, `timeline.link_sort_key`); an undated or start-hidden event goes last by title.
  - Locations tree: a location's own parent wins over a map pin (`locations/locationHierarchy.js`), which fixed Erdalond drawn under Yaara instead of Yuula.
  - NPC page: "Location & Media" split into Whereabouts and Theme Music; one Links tab (events, locations, NPCs, organizations, sessions) replaces Relationships.
  - NPC list: organization filter (members of the chosen organization; Player View drops secret ones).

## Where Claude struggled / where Robert stepped in

- The end of a long event took five rounds: doubled date, no bar when nothing happened inside, no border, no dot, misaligned line. A browser check with his own events before handing over would have caught the alignment (flex halves with unequal padding move the centre line; a grid does not).
- Robert found the visibility buttons missing: the server was still on old code because the restart was held back for a test run, although `--reload` was on. One click against the old server also cleared the new grants of one event. Restart the server first, then run tests.
- The same-date arrows pointed the wrong way at first (seen in Robert's screenshot): a pair took its sides from the zigzag, not from its order.
- Tests caught two older problems: notes saved on a card were lost to the edit form, and any refused action blanked the whole timeline page.
- The backend suite takes over 12 minutes in one run; nine parts on nine temporary databases took about 8.
- Second part:
  - The first search picker put the hint beside the name, and a narrow panel squeezed NPC names to "A…" (Robert's screenshot). The hint now goes under the name. Rendering it in a narrow container before handing over would have caught this.
  - Robert redirected the NPC layout halfway: Claude moved linked locations onto the Info tab, then Robert asked for one Links tab instead.
  - The uvicorn `--reload` server never picked up the anchors / timeline service changes. The ship check found the event order still wrong live, and a restart fixed it. Robert had tested the event order against stale code. Lesson again: restart with `scripts/restart-backend.sh` after every backend edit; don't trust `--reload`.
  - The Erdalond hierarchy bug (a pin child drawn before its real parent was visited) was an old bug in the tree builder, not data.

## Decisions

- Spacing follows the order of events, never the number of years: true scale would leave huge gaps.
- Same-date groups put momentary events on top and long ones below, so the bars run down unbroken.
- `end_description` is shared with the end date, not with "What happened".
- Existing shared events got both new sections, so nobody's view changed until the GM unticks one.
- Month descriptions are readable by every player, like the month names.
- Short fixed lists (era, month, status, sort) stay a plain Select; anything that grows uses `SearchSelect` (a CLAUDE.md rule).
- The link list's order is decided once, on the server; the block reloads it after an add instead of sorting by name.
- A pin places a location in the tree only when it has no parent the reader can see, so a player still finds a pinned place whose parent is hidden.
- Sessions moved into the NPC Links tab with the rest; Player Relationships stays its own GM tab (feelings, not links).

## Open threads

- Robert to set: Second War of the Cosmos → "When it began" on; Age of Chaos → "When and how it ended" off.
- The session page's and the linked-content blocks' quick event forms have no GM notes box (offered, not decided).
- A "major event" card style for big years (offered, not decided).
- Organizations pages still wait for Robert's demo findings (`docs/tickets/organizations.md` T4).
- Running the backend suite in parts was a scratch script; worth adding to `scripts/` if the wait keeps hurting.
- Offered, not decided: one Links tab on organization pages and character sheets too, like the NPC page.
- The Yaara map pin for Erdalond is labelled "Erdalong" (a typo, Robert to fix).

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-21 12:25

**Robert:**
> okay lets continue with the demo prep. Start the front end and backend

**Claude:**
> Both servers are up:
> 
> - **Frontend:** http://localhost:5173
> - **Backend:** http://localhost:8000 (health check passes)
> 
> I'm on a new branch, `feature/demo-prep-2`, taken from the latest `main`. The only uncommitted changes are the session log files left over from the 18th.
> 
> Go ahead with the demo prep and send me what you find. The organizations pages from last session still need your demo findings, so they're a good place to start.

**Commands run:** 5

### 2. 2026-12-21 14:01

**Robert:**
> Lets have the GM private note also on this page when creating a timeline event, not just when editing it after.

**Claude:**
> The **New** and **Edit Timeline Event** dialogs now both have a "GM Notes — Private" box, in the same amber style as the one on the open event card. Refresh the page if the box doesn't show up. All frontend tests pass, but I haven't clicked through it in the browser.
> 
> - **Players:** they never see the box, and nothing they save touches your notes.
> - **Bug fixed along the way:** notes you saved on an open card disappeared from view if you collapsed and reopened it, until the page was refreshed. With the new box, saving the Edit dialog would then have overwritten your newer note with the old one. The card and the dialog now stay in step.
> 
> The main change is in [TimelinePage.jsx](frontend/src/timeline/pages/TimelinePage.jsx). I added tests for creating an event with notes, for the overwrite case, and for players not seeing the box. Nothing is committed yet.
> 
> The session page's "Create new" …

**Commands run:** 8

### 3. 2026-12-21 14:06

**Robert:**
> I dont think the events are lining up right. Look at the War of the Cosmos begins event. It starts before the Atlan Scholars event, but ends after it. Its not really shown here well with the placement. Shouldn't the Cosmos event take up more space on the right so you can see that the Atlan Scholors events take place during it? Even if it messes up the alternating events (left and right) for a bit? What do you think?

**Claude:**
> Yes, I agree: the long event should hold its side for as long as it lasts, and breaking the left/right alternation is worth it. Right now, the only sign that events overlap is a slightly brighter centre line, and it doesn't say which event it belongs to. The layout only uses start dates for order, so the war looks finished before the Scholars event begins.
> 
> Belthil's birth (10,310 BBF) also falls inside the war, so your example would look like this:
> 
> ```
>                           │  ┌───────────────────────────┐
>                           ●──┤ War of the Cosmos Begins  │
>                           │  │ 12,365 → 10,157 BBF       │
>                           │  └─┬─────────────────────────┘
> ┌──────────────────────┐  │    ┃
> │ Alatan Scholars…     ├──●    ┃
> │ 11,079 → 11,048 BBF  │  │    ┃
> └──────────────────────┘  │    ┃
> ┌──────────────────────┐  │    ┃
> │ Belthil is born      ├──○    ┃
> │ 10,31 …

**Commands run:** 1

### 4. 2026-12-21 14:07

**Robert:**
> yes lets do this way and see how it looks

**Claude:**
> Now the full test suite in two halves at once, plus a real-browser render of your exact events. The browser check uses mocked API responses, so your data isn't touched.

**Commands run:** 6

### 5. 2026-12-21 14:10

**Robert:**
> Looks good, but lets remove the end time at the top. So its not doubled.

**Claude:**
> The end date now shows only once. All frontend tests pass, but I haven't looked at the result in a browser, so please check it on your page.
> 
> - **End date:** when a long event has a bar, its card shows only the start date (12,365 BBF), and the end date appears in the "War of the Cosmos ends · 10,157 BBF" row. Long events without a bar, like the Alatan Scholars, still show both dates on the card, since they have no "ends" row.
> - **Broken line at the bottom of the bar:** in your screenshot, the "ends" row sat a little to the left, which broke both the gold bar and the centre line there. The rows should now line up, so both should run straight down.
> 
> I also removed the old brighter shading on the centre line, since the gold bar now shows which events overlap.
> 
> If you want to see how two overlapping long events look, add one that starts during the war, ends after it, and has another event in …

**Commands run:** 3

### 6. 2026-12-21 14:14

**Robert:**
> Yep, looks good.

**Claude:**
> Great, the bar and centre line both run straight now, and the end date shows only once.
> 
> That finishes both timeline changes: GM notes in the event form, and long events holding their side. They're uncommitted on `feature/demo-prep-2`; run `/ship-it` whenever you want them on `main`.
> 
> Send me the next thing you find.

### 7. 2026-12-21 14:15

**Robert:**
> Now look at the Atlan Scholars one. Even through there is not an event between the begin and end can we still have it look like the Cosmos one. With The end date after a line?

**Claude:**
> Every dated event with an end date now looks like the Cosmos one, even when nothing happens during it. All frontend tests pass, but I haven't seen it in a browser, so take a look on your page.
> 
> For Alatan Scholars, the card now shows just 11,079 BBF. A short bar runs down from it to "**Alatan Scholars create the primordial stones.** ends · 11,048 BBF", and Belthil's birth comes after that.
> 
> - **Thinner bar:** the Scholars bar is thinner than the war's, because it happens during the war. If you'd rather have all bars the same thickness, that's a quick change.
> - **Titles in the "ends" row:** the row repeats the event's title, so titles written as sentences read a bit awkwardly. A name like "Creation of the Primordial Stones" would read better there.
> 
> Nothing is committed yet.

**Commands run:** 4

### 8. 2026-12-21 14:18

**Robert:**
> The following are descriptions and titles i need to add to the end of the cosmos event: 
> - The old gods, losing the War of the Cosmos, flee deep into the cosmos slumbering to hopefully be awoken one day when the cosmic threat is gone 
> - Belthil is now the only god
> 
> Can we add the optional ability to add a description to the end of an event?

**Claude:**
> The ending now has its own bordered card, in line with the event's card, and the gold bar runs into the top of it. Your page should pick it up on refresh.
> 
> The test run in progress started before this last change. When it finishes, I'll check the backend results and rerun the frontend tests on the final version, then report back.

**Commands run:** 9

### 9. 2026-12-21 14:22

**Robert:**
> Lets also add another dot on the line for this event. Closed i guess because it is a span like the begin of the event

**Claude:**
> The end of the war now has its own filled dot on the centre line, level with its card and matching the one at the start. Every event with an end date gets one, including the Scholars.
> 
> All frontend tests pass on this final version. **The full backend test run is still going**, so the backend side isn't confirmed yet. I'll tell you how it comes out.
> 
> What's new since you asked for the end description:
> 
> - **End description:** the event form shows an optional "End description" box once the event has an end date. Line breaks are kept, as you've seen with your two lines.
> - **Who sees it:** players see it only if you've shared the event's "What happened" section with them. If an event's description is already shared, anything you write about its ending is visible to those players straight away.
> - **End card:** it has the same border as the event cards, with the gold bar running into the top of …

**Commands run:** 3

### 10. 2026-12-21 14:30

**Robert:**
> We have a problem with big years. 
> First the formating and spacing i put in the desctption doesnt translate to the event card. 
> 
> Also everything is condenced so i have to open it to see everything. This downplays big years that alot happens.

**Claude:**
> Event cards now show the whole description, with your line breaks and spacing kept, so a big year takes up as much room as its text needs. Opening a card no longer repeats the description; it just adds the NPCs, places, sessions and GM notes. All frontend tests pass, but please check how it looks on your page.
> 
> - **Older events:** text you typed with line breaks should show them now, because they were always saved, just not displayed. If this event still shows as one block, the breaks weren't in the saved text and you'd need to add them again through Edit.
> - **Cards on the left side:** longer descriptions are left-aligned so paragraphs and lists are easy to read. Short ones still line up toward the centre.
> - **End cards** keep spacing the same way.
> 
> **The backend tests are still running.** They're about 12 minutes in and still working, not stuck. They cover the end description, and nothi …

**Commands run:** 4

### 11. 2026-12-21 14:38

**Robert:**
> Lets have a big era break. A line or something notating when we cross between eras.

**Claude:**
> The timeline now has a big era break wherever it crosses from one era to the next. All frontend tests pass, but please check how it looks on your page.
> 
> Between "Belthil is killed" (1 BBF) and "Battle of Erdalond" (15 ABF), you should see a full-width gold line with a gold-bordered box in the middle:
> 
> > END OF BEFORE BELTHIL'S FALL
> > **After Belthil's Fall (ABF)**
> 
> - **Placement:** it goes exactly where the era changes, using the dates from your calendar. If a long event spans the change, its gold bar carries on through the break.
> - **When it appears:** only when there are events on both sides, so you won't get a break at the very top or bottom.
> - **Players:** the break never names an era you haven't shared with them.
> - **Eras that run side by side:** if you add one later, it gets its own break where it starts.
> 
> "End of Before Belthil's Fall" is a bit of a mouthful because of the era's n …

**Commands run:** 4

### 12. 2026-12-21 14:45

**Robert:**
> What if i want multiple events on the same date?

**Claude:**
> You can already do that: add as many events as you like with the same date. It just doesn't look good yet:
> 
> - **They don't look simultaneous.** Each event gets its own card and dot, alternating left and right, so three events in 10,000 BBF look like three separate moments.
> - **You can't control their order.** Events with exactly the same date have no set order, so they could even swap places after an edit.
> - **The event form has no Month field**, only Era, Year and Day. You can't use months to put events in order within a year.
> 
> I'd group them under one date, with a single dot and the cards stacked on one side:
> 
> ```
>                             │  ┌─ 10,000 BBF ────────────────┐
>                             │  │ ┌─────────────────────────┐ │
>                             │  │ │ Heart of Yaara created  │ │
>                             │  │ └─────────────────────────┘ │ …

### 13. 2026-12-21 14:49

**Robert:**
> Okay we have a lot here happening on 20 ABF. We need to clean this up. First they all should be pointing to the same dot on the timeline. Maybe we can make a special dot for when multiple things happen on the same day. 
> 
> When multiple things happen on the same day lets set them horrizontally to each other not vertically. This might make things weird with spans. 
> 
> What do you think?

**Claude:**
> I agree on both: one shared, special dot, and events side by side. Side by side also shows "at the same time" better than the stacked box I suggested, so I'd drop that.
> 
> You're right that spans are the tricky part. Their bars have to run down from the card, so anything placed below them gets in the way. The fix is to put the **one-moment events in the top row and the long events beneath them**, on either side of the line. For 20 ABF:
> 
> ```
>                              │
>                          ╔═══╧════╗
>                          ║ 20 ABF ║        ← special dot: larger, with the date
>                          ╚═══╤════╝
>           ┌──────────────────┴──────────────────┐
>           │ Old gods are consumed by something  │
>           │ unknown and terrible.               │
>           └──────────────────┬──────────────────┘
>    ┌──────────────────────┐  │  ┌──────────────────────┐
>    │ Age of Chaos …

### 14. 2026-12-21 14:50

**Robert:**
> Yes and good catch with the month field. It doesnt make sense to have day but not month

**Claude:**
> That's fixed: the backend is now running the new code. **Refresh the page**, open Visibility on an event, and you'll see two more buttons next to "What happened": **When it began** and **When and how it ended**.
> 
> **For your two events:**
> - **Second War of the Cosmos:** turn on **When it began**. Both its dates are hidden from players right now, because a click in that dialog while the old server was running cleared them. Leave the end off.
> - **Age of Chaos:** turn off **When and how it ended**.
> 
> Your other shared events still show players what they did before.
> 
> **What players see:**
> - **End hidden:** the event looks like an ordinary one that began in 20 ABF, with no bar, "Span" label or end card to hint at more.
> - **Beginning hidden:** the event sits at its end date, marked "Ended".
> 
> You'll see "End not shared" on the end card, and Player View now leaves out hidden parts too. Hidden date …

**Commands run:** 33

### 15. 2026-12-21 15:11

**Robert:**
> <task-notification>
> <task-id>b1wt24nco</task-id>
> <tool-use-id>toolu_01BPgzprnJAStuWgZ1TsRcmu</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\a28ef448-e55b-4410-aa89-a833f2aabb4a\tasks\b1wt24nco.output</output-file>
> <status>completed</status>
> <summary>Background command "Run the whole backend suite in nine isolated parts" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> The backend tests are finished, and today's work now passes on both sides.
> 
> The full backend run had 1,757 passes and one failure. The failure was an outdated test, not a bug: it expected an event to have only one shareable part ("What happened"), and there are now three. I updated it and reran it with the other new timeline and calendar tests, and all 19 pass. The database updates also match the code.
> 
> **Built today, all uncommitted on `feature/demo-prep-2`:**
> - GM notes, an end description and a Month field in the event form
> - Bars and end cards for long events
> - Full descriptions on the cards, with your line breaks kept
> - Era breaks
> - One shared dot for events on the same date, with arrows to reorder them
> - Separate visibility for an event's beginning and end
> - Descriptions and GM notes for months
> 
> **Still for you to do:** turn **When it began** back on for the Second War of the Cosmo …

**Commands run:** 3

### 16. 2026-12-21 15:16

**Robert:**
> Things are looking good. Lets /ship-it

**Claude:**
> Shipped: `main` is now at `2d34e79` and pushed. The feature branch is deleted.
> 
> **Checks before the merge**
> - **Tests:** all 4,382 frontend tests pass and the production build works. In the full backend run, one outdated test failed; I fixed it and it passes now.
> - **In the real app:** I ran the new timeline as both a GM and a player in a throwaway world, and all 10 checks passed. That included confirming the server never sends a hidden end date to a player. The test world and accounts are deleted.
> - **GitHub's own checks (CI)** start on the push, and I haven't seen their result yet.
> 
> **Not live yet:** this is only on `main`. Your players won't see it until you run `/release`, which also applies the four database changes to production.
> 
> **If you ever roll that release back:** the older version doesn't know an end date can be hidden, so players would see those dates again until you move f …

**Commands run:** 7

### 17. 2026-12-21 18:03

**Robert:**
> In organizations. This drop down, which we use alot other places, gets too long when there are a lot of items. We need a better way to link existing things.

**Claude:**
> I replaced the long dropdown with a searchable picker. It's now used everywhere you pick an existing item from a list that can grow. Vite is still running, so it's already on your screen after a refresh.
> 
> **How it works**
> - Click the box and it opens a search field above the list. Typing narrows the list as you go.
> - The list now stops at about 8 rows and scrolls, so it no longer runs off the screen.
> - Each choice shows a short hint beside it:
>   - **Events:** the date (e.g. "20 ABF"). You can search by it, so typing "20 ABF" finds everything in that year.
>   - **Locations:** the location type.
>   - **NPCs:** the occupation.
>   - **Organizations:** the organization type.
> - Arrow keys and Enter pick a choice. Escape or clicking elsewhere closes the list.
> 
> **Where it's used**
> - **Organizations:** the Locations and Timeline tabs, linking an organization, and adding members.
> - **Character and NP …

**Files edited:** `frontend/src/shared/components/SearchSelect.jsx`, `frontend/src/shared/components/SearchSelect.test.jsx` · **Commands run:** 31

### 18. 2026-12-21 18:12

**Robert:**
> Lets put linked events in timeline order not the order we linked them

**Claude:**
> Linked events now list in timeline order, earliest first, matching the Timeline page. On the Templa Council, Citadel Construction (16,596 BBF) now comes before Aredhel becomes leader (507 BBF). Refresh the page to see it. The backend already picked up the change.
> 
> - **Undated events** go at the end, in title order.
> - **Events whose beginning a player can't see** also go at the end for that player, so where an event sits never reveals its hidden date. You still see them in date order.
> - **Newly linked or created events** go straight into date order; they used to be placed alphabetically.
> - **Everywhere:** the same list is used on character, NPC and organization pages, so their linked events are in date order too. Locations and NPCs stay alphabetical.
> 
> All tests pass: 4,396 frontend and 1,760 backend, including new ones for this ordering. This change and the search picker are both on `feat …

**Commands run:** 17

### 19. 2026-12-21 18:29

**Robert:**
> NPC link is all messed up on the event card

**Claude:**
> I fixed the picker so NPC names aren't cut down to "A…" anymore. Each choice now shows the name on the first line and the occupation in smaller text underneath, and both get the full width of the panel. The fix is in the shared picker, so it applies everywhere it's used. Refresh to see it.
> 
> I also took the occupation off the closed box once you've picked someone, because it was squeezing the name there too. The box now shows just the name.
> 
> One entry in your screenshot had no visible name, only "Khila Representative on the Templa Co…". That should show its name now. If it still doesn't, that NPC is probably missing a name, which you'd fix on its own page.
> 
> The picker and Timeline tests pass, and the change is still on `feature/searchable-link-picker`.

**Files edited:** `frontend/src/shared/components/SearchSelect.jsx` · **Commands run:** 2

### 20. 2026-12-21 18:40

**Robert:**
> Take a look at my location Erdalond. I have a pin for it on the main Yaara map, but on the map it sits in Yuula. I was trying to change the hierarchy so its under Yuula, but its not working

**Claude:**
> Your change to Erdalond did save: in the database its parent has been Yuula since 6:39 PM today. The problem was in how the locations tree was drawn, and that's fixed now. Refresh to see it.
> 
> **What went wrong:** the tree counts two things as "this place is inside that one":
> - the parent you set for it;
> - being pinned on another place's map.
> 
> Erdalond is pinned on the Yaara map, so it counted as inside both Yaara and Yuula. The tree draws Yaara's direct children first and shows each place only once. Erdalond got drawn under Yaara and never appeared under Yuula. Yaara's own Hierarchy tab had the same problem.
> 
> **The fix:** a parent you set now always wins. A map pin only places a location in the tree if it has no parent, or its parent is hidden from the person viewing. In that second case a player still finds Erdalond under Yaara, where it's pinned. The tree and the Hierarchy tab now use …

**Commands run:** 18

### 21. 2026-12-21 18:44

**Robert:**
> For NPCs we have a location and media card. Weird thing to mix. Lets seperate that and give more ability to link locations like we do events. So we can link where they were born or places important to this npc with a tag for why its important. Like events.

**Claude:**
> The NPC page now has one **Links** tab that holds everything linked to the NPC. It replaces the Relationships tab. Refresh an NPC page to see it.
> 
> - **Links tab:** Timeline Events, Locations, NPCs, Organizations, and the Sessions list. I moved Sessions in too, since it's also a list of what the NPC is linked to.
> - **Locations:** each place gets a "how it's linked" tag, the same way events do. The example text reads "e.g. Born here, hideout, homeland".
> - **Info tab:** the old "Location & Media" card is now two cards, each with its own Save:
>   - **Whereabouts:** last known location and last seen notes.
>   - **Theme Music:** the link, upload and player.
> - **Player Relationships:** the GM-only tab stays separate. It describes how each player feels about the NPC, which isn't a link to content.
> 
> All 4,402 frontend tests pass. This is on the same branch as the rest of today's changes.
> 
> Organizat …

**Commands run:** 14

### 22. 2026-12-21 18:51

**Robert:**
> For the npc list add a drop down for organizations

**Claude:**
> The NPC list now has an organizations dropdown between the location and status filters. Pick "The Templa Council" and you'll see only its members; "All organizations" clears it. Refresh the NPC list to see it.
> 
> - **Search:** like the other pickers, you can type to search, and each organization shows its type underneath.
> - **Membership:** the filter goes by who you've added on the organization's Members tab, not by occupation text such as "Member of the Templa Council".
> - **Secret memberships:** you see them as GM. Player View leaves them out, and players never see them, because the server doesn't send them.
> - **No organizations:** the dropdown stays hidden in a world that has none.
> - **Combining filters:** it works alongside search, location and status.
> 
> All 4,406 frontend tests pass. This is on `feature/searchable-link-picker` with the rest of today's changes. Run `/ship-it` when you're …

**Commands run:** 9

### 23. 2026-12-21 18:56

**Robert:**
> wonderful lets /ship-it

**Claude:**
> This is now on `main` (`11db101`) and pushed, and the feature branch is deleted.
> 
> **Before shipping**
> - **Tests:** all 4,406 frontend and 1,760 backend tests pass, the build works, and the feat-coverage check passes.
> - **In the app:** I checked your own Yaara world in a browser without changing anything:
>   - the organization filter keeps Aredhel and drops Barazughn;
>   - the NPC Links tab shows events, locations and NPCs;
>   - Erdalond appears once in the locations tree.
> - **GitHub's checks (CI)** start on the push, and I haven't seen their result yet.
> 
> **The backend was running old code for part of this session.** Its auto-reload never picked up today's backend changes. Linked events on the Templa Council still showed Aredhel before Citadel Construction until I restarted it with the project's restart script. It's correct now, but anything you tested against the backend after those edits r …

**Commands run:** 17
