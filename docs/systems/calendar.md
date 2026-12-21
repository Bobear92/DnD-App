# Calendar — eras, absolute years, and each campaign's date

Read before touching `gm/campaigns/campaign_tools/calendar`, its migrations, or test teardown.

## No circular FK any more (T4)
- The calendar used to hold the current date (`campaign_calendars.current_era_id → calendar_eras`, which closed a cycle
  with `calendar_eras.calendar_id`). World vs campaign T4 moved the date to each campaign (`campaigns.current_*`,
  migration `e5a2b8c1d9f3`), so the cycle is gone: `conftest.py`'s `_CIRCULAR_FK_NULLIFIERS` is empty.
- Test teardown still uses raw `DROP SCHEMA public CASCADE`.
- How the per-campaign date is read and written: [worlds-and-visibility](worlds-and-visibility.md#each-campaigns-own-date-t4).
- Eras are shared with players by grants (content type `era`); `EraDating` in `timeline/service.py` formats every
  `era_dates` list in only the eras the reader may see.

## Loose dates (timeline events)
- `timeline_events.date_qualifier` — `on` (default) | `before` | `after` | `around` — says how the START date reads:
  "Before 30,000 BBF", "After …", "c. 25,783 BBF" (Robert, 2026-12-17: lore dated only as "pre 30,000").
- It never changes `absolute_year`; the list's ORDER BY ranks `before` ahead of and `after` behind the other events of
  the same absolute year (`_QUALIFIER_RANK`). The wording is added by `link_summary` (backend) and
  `frontend/src/timeline/dateQualifier.js` (Timeline cards, LocationDetail's events card). A player who may date an
  event may set it (`player_piece_fields`).

## Order within a date
- Events of exactly the same date (absolute year + qualifier + month + day) follow `timeline_events.position`, then id.
  The GM sets it with `PUT …/timeline/order` (every event of the date, 409 on a stale list). It is not history: a
  position is left out of revisions' comparison and never restored.

## Months
- `description` is read by every member of the world, like the name; `gm_notes` is stripped for players in
  `calendar/service.py` `_calendar_out`.

## Era math
- **Absolute year**: a hidden internal integer used for sorting/conversion; never shown to the GM or players.
- `era_to_absolute(era, era_year)`: `era_year + epoch_offset` (ascending) or `epoch_offset - era_year` (descending).
- `absolute_to_era(era, absolute_year)`: the reverse.
- **No year 0**: adjacent opposite-direction eras (e.g. BBF/ABF) are offset by 1; BBF 1 = absolute X, ABF 1 = absolute
  X+1 (achieved via the transition anchor).
- **Transition anchor** (descending era, `anchor_this_year=None`): year 1 of the descending era is the year immediately
  BEFORE the anchor reference year.
- **`_load_calendar(db, cal)`** manually attaches `.seasons`, `.months`, `.eras` as Python attributes on the ORM object
  so Pydantic `from_attributes=True` can serialize them (they are not SQLAlchemy relationships).
