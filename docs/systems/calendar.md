# Calendar — eras, absolute years, and the circular FK

Read before touching `gm/campaigns/campaign_tools/calendar`, its migrations, or test teardown.

## Circular FK
- `campaign_calendars.current_era_id → calendar_eras` and `calendar_eras.calendar_id → campaign_calendars` form a cycle.
- Resolved with `use_alter=True, name="fk_calendar_current_era"` on the `current_era_id` FK — SQLAlchemy emits it as
  `ALTER TABLE` after creation and excludes it from the topological sort.
- Test teardown uses raw `DROP TABLE IF EXISTS ... CASCADE` instead of `Base.metadata.drop_all()` (which can't sort
  circular FKs).
- `conftest.py` nullifies `current_era_id` before each test's delete:
  `_CIRCULAR_FK_NULLIFIERS = ["UPDATE campaign_calendars SET current_era_id = NULL"]`.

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
