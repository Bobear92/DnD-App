import { describe, it, expect } from 'vitest';
import { asPlayersSee, layoutTimeline, placeableEvents, spanEnd, startsBy } from './timelineLayout';

const ev = (id, start, end = null, extra = {}) => ({
  id, absolute_year: start, year: start, era_id: 1, month_order: null, day: null,
  end_absolute_year: end, end_year: end, end_month_order: null, end_day: null, ...extra,
});
const summary = (rows) => rows.map(r => `${r.type === 'end' ? 'end ' : ''}${r.event.id}:${r.side}`);
const barsOf = (rows, i) => rows[i].bars.map(b => `${b.event.id}:${b.side}:${b.lane}:${b.part}${b.thin ? ':thin' : ''}`);

describe('layoutTimeline', () => {
  it('alternates when nothing overlaps', () => {
    const rows = layoutTimeline([ev('a', 1), ev('b', 2), ev('c', 9)]);
    expect(summary(rows)).toEqual(['a:left', 'b:right', 'c:left']);
    expect(rows.every(r => r.bars.length === 0 && r.indent === 0)).toBe(true);
  });

  it('a long event with nothing inside it still gets its bar and its end row', () => {
    const rows = layoutTimeline([ev('a', 1), ev('b', 2, 5), ev('c', 9)]);
    expect(summary(rows)).toEqual(['a:left', 'b:right', 'end b:right', 'c:left']);
    expect(barsOf(rows, 1)).toEqual(['b:right:0:start']);
    expect(rows[3].bars).toEqual([]);
  });

  it("Robert's case: the war holds its side, its events go opposite, then the zigzag resumes", () => {
    const rows = layoutTimeline([
      ev('first', -20000), ev('war', -12365, -10157), ev('scholars', -11079, -11048), ev('belthil', -10310), ev('aglarond', -653),
    ]);
    expect(summary(rows)).toEqual(
      ['first:left', 'war:right', 'scholars:left', 'end scholars:left', 'belthil:left', 'end war:right', 'aglarond:right']);
    expect(barsOf(rows, 1)).toEqual(['war:right:0:start']);
    expect(barsOf(rows, 3)).toEqual(['war:right:0:through', 'scholars:left:0:end:thin']);
    expect(barsOf(rows, 4)).toEqual(['war:right:0:through']);
    expect(barsOf(rows, 5)).toEqual(['war:right:0:end']);
    expect(rows[6].bars).toEqual([]);
  });

  it('an overlapping second long event gets a thin bar on its own side, and shared events sit beside it', () => {
    const rows = layoutTimeline([ev('a', 1, 10), ev('b', 3, 20), ev('both', 5), ev('onlyB', 15)]);
    expect(summary(rows)).toEqual(['a:left', 'b:right', 'both:right', 'end a:left', 'onlyB:left', 'end b:right']);
    expect(barsOf(rows, 1)).toEqual(['a:left:0:through', 'b:right:0:start:thin']);
    expect(rows[2].indent).toBe(1); // clears b's bar
    expect(rows[4].indent).toBe(0);
  });

  it('a third long event beside a bar takes the next lane', () => {
    const rows = layoutTimeline([ev('a', 1, 90), ev('b', 2, 80), ev('c', 3, 70), ev('d', 4)]);
    expect(barsOf(rows, 2)).toContain('c:right:1:start:thin');
    expect(summary(rows)).toEqual(
      ['a:left', 'b:right', 'c:right', 'd:left', 'end c:right', 'end b:right', 'end a:left']);
    expect(rows[3].indent).toBe(1);
  });
});

describe('events of the same date', () => {
  const row = (r) => (r.type === 'moments' ? `moments ${r.events.map(e => e.id).join(',')}`
    : `${r.type} ${r.event.id}${r.side ? `:${r.side}` : ''}${r.also ? ` + ${r.also.event.id}:${r.also.side}` : ''}`);

  it("Robert's 20 ABF: one dot, the moment first, then both long events either side with clean bars", () => {
    const rows = layoutTimeline([ev('battle', 15), ev('war', 20, 421), ev('chaos', 20, 551), ev('gods', 20)]);
    expect(rows.map(row)).toEqual([
      'event battle:left', 'date war', 'moments gods', 'event war:left + chaos:right', 'end war:left', 'end chaos:right']);
    expect(barsOf(rows, 3)).toEqual(['war:left:0:start', 'chaos:right:0:start']); // equals, so neither is thin
    expect(rows[2].lastOfDate).toBe(false);
    expect(rows[3]).toMatchObject({ sameDate: true, lastOfDate: true });
  });

  it('only exactly the same date groups', () => {
    const rows = layoutTimeline([
      ev('before', 20, null, { date_qualifier: 'before' }), ev('year', 20), ev('month', 20, null, { month_order: 2 }),
      ev('d5', 20, null, { month_order: 2, day: 5 }), ev('d5b', 20, null, { month_order: 2, day: 5 }),
    ]);
    expect(rows.map(row)).toEqual(
      ['event before:left', 'event year:right', 'event month:left', 'date d5', 'moments d5,d5b']);
    expect(rows[4].lastOfDate).toBe(true);
  });

  it('a third long event takes another row; every event is still placed once', () => {
    const rows = layoutTimeline([ev('a', 1, 50), ev('b', 1, 60), ev('c', 1, 70)]);
    expect(rows.map(row).slice(0, 3)).toEqual(['date a', 'event a:left + b:right', 'event c:left']);
    expect(rows[2].indent).toBe(1);
  });

  it('a pair always reads left to right in its order, whatever side came before', () => {
    const pair = [ev('x', 5, 50), ev('y', 5, 60)];
    [[], [ev('p', 1)], [ev('p', 1), ev('q', 2)], [ev('p', 1, 90), ev('q', 2, 90)]].forEach(before => {
      const paired = layoutTimeline([...before, ...pair]).find(r => r.sameDate);
      expect([paired.event.id, paired.side, paired.also.event.id, paired.also.side]).toEqual(['x', 'left', 'y', 'right']);
    });
  });

  it('during another long event: its bar runs on past the shared date', () => {
    const rows = layoutTimeline([ev('war', 1, 90), ev('x', 5), ev('y', 5)]);
    expect(barsOf(rows, 1)).toEqual(['war:left:0:through']);
    expect(barsOf(rows, 2)).toEqual(['war:left:0:through']);
  });
});

describe('a long event ending on the date of something else (Robert, 2026-12-27)', () => {
  const show = (r) => (r.type === 'moments' ? `moments [${r.ends.map(e => e.id)}] ${r.events.map(e => e.id)}`
    : `${r.type} ${r.event.id}${r.side ? `:${r.side}` : ''}`);

  it("Robert's case: the war's end and the old gods' slumber share one date, the bar running into their box", () => {
    [{}, { oneSide: true }].forEach(options => {
      const rows = layoutTimeline([ev('war', -12365, -10157), ev('belthil', -10310), ev('slumber', -10157), ev('z', 5)], [], options);
      expect(rows.map(show).slice(2, 4)).toEqual(['date slumber', 'moments [war] slumber']);
      expect(rows).toHaveLength(5); // no row of its own for the end
      expect(rows[2].bars.map(b => b.part)).toEqual(['through']);
      expect(rows[3].bars.map(b => b.part)).toEqual(['end']);
      expect(rows[4].bars).toEqual([]);
    });
  });

  it('one war ends as the next begins: the end first, then the new bar, which is not thin', () => {
    const rows = layoutTimeline([ev('one', 1, 10), ev('two', 10, 20)]);
    expect(rows.map(show)).toEqual(['event one:left', 'date two', 'moments [one] ', 'event two:left', 'end two:left']);
    expect(barsOf(rows, 3)).toEqual(['two:left:0:start']);
  });

  it('two that end together share the date, while a third runs on', () => {
    const rows = layoutTimeline([ev('long', 1, 90), ev('a', 2, 10), ev('b', 3, 10)]);
    expect(rows.map(show).slice(3)).toEqual(['date b', 'moments [b,a] ', 'end long:left']);
    expect(rows[3].atEnd).toBe(true);
    expect(rows[4].bars.map(b => `${b.event.id}:${b.part}`)).toEqual(['long:through', 'a:end', 'b:end']);
  });

  it('not when the dates only might be the same: a loose date, or a month known for just one of them', () => {
    [{ date_qualifier: 'before' }, { date_qualifier: 'after' }, { month_order: 2 }].forEach(extra => {
      const rows = layoutTimeline([ev('war', 1, 10), ev('x', 10, null, extra)]);
      expect(rows.map(r => r.type).sort()).toEqual(['end', 'event', 'event']);
    });
  });

  it('events that begin and end on one date say it once', () => {
    const rows = layoutTimeline([ev('a', 5, 5), ev('b', 5, 5)]);
    expect(rows.filter(r => r.type === 'date')).toHaveLength(1);
    expect(rows.filter(r => r.type === 'end')).toHaveLength(2);
  });
});

describe('oneSide (a phone): every card right of the line', () => {
  it("Robert's case: the war still holds a lane, and what happens meanwhile moves one lane out", () => {
    const rows = layoutTimeline([
      ev('first', -20000), ev('war', -12365, -10157), ev('scholars', -11079, -11048), ev('belthil', -10310), ev('aglarond', -653),
    ], [], { oneSide: true });
    expect(summary(rows)).toEqual(
      ['first:right', 'war:right', 'scholars:right', 'end scholars:right', 'belthil:right', 'end war:right', 'aglarond:right']);
    expect(rows.map(r => r.indent)).toEqual([0, 0, 1, 1, 1, 0, 0]);
    expect(barsOf(rows, 3)).toEqual(['war:right:0:through', 'scholars:right:1:end:thin']);
  });

  it('two long events of one date take a row each, never an `also` across the line', () => {
    const rows = layoutTimeline([ev('war', 20, 421), ev('chaos', 20, 551)], [], { oneSide: true });
    const same = rows.filter(r => r.sameDate);
    expect(same.map(r => `${r.event.id}:${r.side}:${r.indent}`)).toEqual(['war:right:0', 'chaos:right:1']);
    expect(same.every(r => !r.also)).toBe(true);
  });
});

describe('a beginning or an end that is not shared', () => {
  const age = { ...ev('age', 20, 551), description: 'Horror.', end_description: 'Dawn.', date_qualifier: 'after', era_dates: [{}] };

  it("player view cuts what the event's shared sections leave out", () => {
    expect(asPlayersSee(age)).toBe(age); // a player's row: the server has cut it already
    const begun = asPlayersSee({ ...age, shared_sections: ['description', 'start'] });
    expect(begun).toMatchObject({ absolute_year: 20, description: 'Horror.', end_absolute_year: null, end_year: null, end_description: null });
    const ended = asPlayersSee({ ...age, shared_sections: ['end'] });
    expect(ended).toMatchObject({ absolute_year: null, year: null, date_qualifier: 'on', era_dates: [], description: null, end_year: 551 });
  });

  it('an event known only by its end stands there, in order, as a moment', () => {
    const eras = [{ id: 1, name: 'After', abbreviation: 'ABF' }];
    const ended = { ...age, absolute_year: null, year: null, end_era_id: 1 };
    const placed = placeableEvents([ended, ev('a', 5), ev('b', 551), ev('c', 600), ev('undated', null)], eras);
    expect(placed.map(e => e.id)).toEqual(['a', 'b', 'age', 'c']);
    expect(placed[2]).toMatchObject({ endOnly: true, absolute_year: 551, description: 'Horror.\n\nDawn.' });
    expect(placed[2].era_dates[0]).toMatchObject({ abbreviation: 'ABF', year: 551 });
    expect(spanEnd(placed[2], eras)).toBeNull();
  });
});

describe('era breaks', () => {
  const BBF = { id: 1, name: 'Before', direction: 'descending', era_start_absolute: null, era_end_absolute: 0 };
  const ABF = { id: 2, name: 'After', direction: 'ascending', era_start_absolute: 1, era_end_absolute: null };
  const kinds = (rows) => rows.map(r => (r.type === 'era' ? 'ERA' : `${r.type} ${r.event.id}`));

  it('one break where BBF gives way to ABF, naming both', () => {
    const rows = layoutTimeline([ev('killed', 0), ev('battle', 15)], [ABF, BBF]);
    expect(kinds(rows)).toEqual(['event killed', 'ERA', 'event battle']);
    expect(rows[1].begins).toEqual([ABF]);
    expect(rows[1].ends).toEqual([BBF]);
  });

  it('none when every event is on one side of it', () => {
    expect(kinds(layoutTimeline([ev('a', 5), ev('b', 9)], [ABF, BBF]))).toEqual(['event a', 'event b']);
    expect(kinds(layoutTimeline([ev('a', -5), ev('b', -2)], [ABF, BBF]))).toEqual(['event a', 'event b']);
  });

  it('a long event crossing it keeps its bar through the break; one ending before it ends first', () => {
    const rows = layoutTimeline([ev('short', -20, -10), ev('long', -9, 30), ev('b', 40)], [ABF, BBF]);
    expect(kinds(rows)).toEqual(['event short', 'end short', 'event long', 'ERA', 'end long', 'event b']);
    expect(barsOf(rows, 3)).toEqual([expect.stringMatching(/^long:\w+:0:through$/)]);
  });

  it('an era running alongside another gets its own break where it starts', () => {
    const side = { id: 3, name: 'Side', direction: 'ascending', era_start_absolute: 20, era_end_absolute: null };
    const rows = layoutTimeline([ev('a', -1), ev('b', 5), ev('c', 25)], [ABF, BBF, side]);
    expect(kinds(rows)).toEqual(['event a', 'ERA', 'event b', 'ERA', 'event c']);
    expect(rows[3]).toMatchObject({ begins: [side], ends: [] });
  });
});

describe('spanEnd / startsBy', () => {
  it('an end year without an era counts in the start era, backwards when it descends', () => {
    const e = { ...ev('a', -100), year: 100, end_year: 80 };
    expect(spanEnd(e, [{ id: 1, direction: 'descending' }]).year).toBe(-80);
    expect(spanEnd({ ...ev('b', 100), end_year: 120 }, [{ id: 1, direction: 'ascending' }]).year).toBe(120);
    expect(spanEnd(e, [])).toBeNull();
    expect(spanEnd(ev('c', 5))).toBeNull();
  });

  it('within the end year, compares month and day when both are known', () => {
    const end = { year: 5, month: 3, day: 10 };
    const at = (month_order, day, extra) => ev('x', 5, null, { month_order, day, ...extra });
    expect(startsBy(at(3, 10), end)).toBe(true);
    expect(startsBy(at(3, 11), end)).toBe(false);
    expect(startsBy(at(4, 1), end)).toBe(false);
    expect(startsBy(at(null, null), end)).toBe(true);
    expect(startsBy(at(null, null, { date_qualifier: 'after' }), end)).toBe(false);
  });

  it('an end day alone ends in the start month of the start year', () => {
    expect(spanEnd(ev('a', 5, null, { month_order: 2, day: 1, end_day: 9 }))).toEqual({ year: 5, month: 2, day: 9 });
  });
});
