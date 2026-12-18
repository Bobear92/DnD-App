# Organizations

Councils, resistances, guilds, cults: a group of people with its own page. World content, like NPCs and locations, so
sharing, editing and history work as described in [worlds-and-visibility](worlds-and-visibility.md). The plan and the
remaining tickets are in [docs/tickets/organizations.md](../tickets/organizations.md).

## The page (T1)
- Backend module `gm/campaigns/campaign_tools/organizations/`, mounted under both the campaign and the world address.
- GM only: create from this page, GM notes, sharing, restore. A player makes one from their character sheet (below). A player the GM gave "Can edit" changes the name and the sections
  shared with them.
- **Sections** (`REVEALABLE_TYPES["organization"]`): `details` (type, status, emblem, summary, description),
  `beliefs` (goals, beliefs, methods) and `members` (below). A new organization is shared with no one.
- `org_type` is free text (the form only suggests); `status` is `active | disbanded | secret | unknown` or null. The
  status "Secret" is a label in the story. It hides nothing: sharing does that.
- Deleting one takes its grants and emblem file; its history keeps the last text, readable by the GM.
- The page sends only the fields that changed, from one save bar shared by all its tabs.
- A Feedback report sent from its page carries a copy of it as the sender reads it, without the GM notes.
- `<EditableImage>` (shared) is the click-to-enlarge, upload and remove box, used by the emblem and the NPC portrait.

## Members (T2)
`organization_members`: one NPC **or** one character per row, with a role, a Secret switch, a private GM note and the
GM's order. Backend `organizations/members.py`; frontend `<MembershipBlock>`, the one component for both ends: the
organization's Members tab, and `<PersonOrganizations>` on the NPC's Relationships tab and the sheet's Backstory tab.

**Who sees a membership** is decided only in `members._visible_rows`, whichever end is asked. A player needs all of:
- the organization is shared with them, **and** its `members` section;
- they can see the person (shared with them, or their own character);
- it is not secret. One exception: the **owner of a secret member character** sees it, marked Secret, on their sheet and
  on the organization's Members tab. The exception covers only the secret flag, not the two rules above.

Whatever is left out leaves no trace: no count, no "and others", and `position` is never returned (a gap would show). An
unshared portrait, emblem or type is null inside the membership too.

Rules (Robert, 2026-12-18):
- **Only the GM manages members**, also for a player with "Can edit". The role check runs before any lookup, so every
  refusal is the same: "already a member" would give a secret one away.
- A new member starts visible. One membership per person per organization; former members stay, said in the role.
- The GM adds from any of the three pages. Any character of the world can be a member.
- **A moved character**: the copy gets its memberships (`copy_memberships`, called by `move_character`). The organization
  lists only the current version (`superseded_by_id` is null); the frozen original keeps its own on its sheet. An older
  version cannot be added. The two rows are separate from then on: making the copy secret does not change the original's.
- A world-building campaign shows no character members (they are kept).
- `members` is a section with no columns, so members are not in the organization's history, and a restore leaves them.

An organization shared before T2 has Members off until the GM turns it on.

## Places and events (T3)
`organization_locations` and `organization_timeline_events`, each with how it is linked ("Headquarters", "Founded here").
The organization is a starting point: the `organization` row of `ANCHORS` in `gm/worlds/anchors.py`, so creating, linking
and unlinking work exactly as from an NPC
([worlds-and-visibility](worlds-and-visibility.md#creating-from-a-starting-point)), a player with "Can edit" included.
- **Its page**: the Locations and Timeline tabs, one `<LinkedContentBlock>` each. A reader who gets no link gets no tab.
- **The other side**: an Organizations tab on the location's page and a list in the opened event
  (`LinkedOrganizations.jsx`, read by `organizations/links.py`). The GM links and unlinks there too, through the same
  anchor routes; everyone else reads.
- **A player sees a link** only when both ends are shared with them, from either side. There is no secret switch here:
  to hide a hideout, do not share the location (or the organization).
- **NPCs and characters are not linked this way.** They are members, which can be secret and which only the GM manages; the
  row says so in `linked_elsewhere`. `test_anchors.py` lists every such declared exception.

## Made by a player (Robert, 2026-12-18)
A player gets an organization to edit in two ways: the GM gives them "Can edit", or they make one from **their own
character's sheet** (Backstory tab, "Create organization": a name and the character's role).
- It is the `character` × `organization` pair of `anchors.py`, so it is shared once with everyone who sees the character,
  its maker gets "Can edit", and its history starts. The character becomes its first member (not secret).
- The pair is **create-only** (`LinkSpec.create_only`): listing, joining an existing organization and leaving are 404
  there. Members are read and managed only in `members.py`, so the maker still cannot add or remove members.
- Not from an NPC or from another organization.
- **Delete**: its maker, until someone else has saved it or added a member, a place or an event
  (`player_delete_refusal`). The refusal never says which, because a member can be secret.
