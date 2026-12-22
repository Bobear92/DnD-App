import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RestResourceTracker, {
  RestUseSteppers, RestResourceControl, shortResourceLabel, USE_ROW, USE_ROW_BODY,
} from '@/characters/components/sheets/classSheet/RestResourceTracker';

// RestUseSteppers is the inline − / + stepper the hand-written sheets use for a
// rest-rechargeable count. The rule under test: a player may SPEND (+) but never
// RECOVER (−); the − recover button is GM-only. The count comes back only from a rest.
describe('RestUseSteppers — spend/recover gating', () => {
  const base = { usedKey: 'rages_used', used: 1, total: 3, label: 'Rage' };

  it('a player (no isGm) sees + (spend) but not − (recover)', () => {
    render(<RestUseSteppers {...base} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Use Rage')).toBeInTheDocument();
    expect(screen.queryByLabelText('Recover Rage')).not.toBeInTheDocument();
  });

  it('the + spends a use (increments the used key)', () => {
    const onChange = vi.fn();
    render(<RestUseSteppers {...base} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Use Rage'));
    expect(onChange).toHaveBeenCalledWith({ rages_used: 2 });
  });

  it('the + is disabled once every use is spent', () => {
    render(<RestUseSteppers {...base} used={3} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Use Rage')).toBeDisabled();
  });

  it('the GM (isGm) gets the − recover button and it decrements the used key', () => {
    const onChange = vi.fn();
    render(<RestUseSteppers {...base} onChange={onChange} isGm />);
    fireEvent.click(screen.getByLabelText('Recover Rage'));
    expect(onChange).toHaveBeenCalledWith({ rages_used: 0 });
  });

  it('the GM − is disabled when nothing is spent', () => {
    render(<RestUseSteppers {...base} used={0} onChange={vi.fn()} isGm />);
    expect(screen.getByLabelText('Recover Rage')).toBeDisabled();
  });

  it('readOnly renders nothing', () => {
    const { container } = render(<RestUseSteppers {...base} onChange={vi.fn()} isGm readOnly />);
    expect(container).toBeEmptyDOMElement();
  });
});

// RestResourceControl's two optional secondary rows. Both let ONE Use button drive TWO counters,
// but in opposite directions, which is why they are separate props rather than one "linked row".
describe('RestResourceControl — fallbackRow (free use, then pay from a pool)', () => {
  const free = {
    key: 'telekinetic_movement_used', label: 'Telekinetic Movement — free use (Short Rest)',
    recharge: 'short', total: 1, used: 0, remaining: 1,
  };
  const pool = {
    key: 'psionic_energy_used', label: 'Psionic Energy Dice — d8 (Long Rest)',
    recharge: 'long', total: 4, used: 0, remaining: 4,
  };
  const use = () => fireEvent.click(screen.getByLabelText(/^Use Telekinetic Movement/));
  const confirm = () => fireEvent.click(screen.getByTestId('rest-use-confirm-button'));

  // The bug this whole prop exists for: a bare "1 / 1" beside a feature that ALSO spends a shared
  // pool reads as "you can do this once", which is what sent the reader looking for the bug.
  it('names which cost each count belongs to', () => {
    render(<RestResourceControl row={free} fallbackRow={pool} onChange={vi.fn()} />);
    expect(screen.getByText(/Free use 1 \/ 1/)).toBeInTheDocument();
    expect(screen.getByText(/Psionic Energy Dice 4 \/ 4/)).toBeInTheDocument();
  });

  it('spends the free use first, leaving the pool alone', () => {
    const onChange = vi.fn();
    render(<RestResourceControl row={free} fallbackRow={pool} onChange={onChange} />);
    use(); confirm();
    expect(onChange).toHaveBeenCalledWith({ telekinetic_movement_used: 1 });
  });

  // The regression: Use used to go dead here while four legal uses remained.
  it('stays usable once the free use is spent, and spends a die instead', () => {
    const onChange = vi.fn();
    const spentFree = { ...free, used: 1, remaining: 0 };
    render(<RestResourceControl row={spentFree} fallbackRow={pool} onChange={onChange} />);
    expect(screen.getByText(/Free use spent/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Use Telekinetic Movement/)).not.toBeDisabled();
    use(); confirm();
    expect(onChange).toHaveBeenCalledWith({ psionic_energy_used: 1 });
  });

  it('says the free use is gone and names the real cost in the confirm dialog', () => {
    render(
      <RestResourceControl
        row={{ ...free, used: 1, remaining: 0 }} fallbackRow={pool} onChange={vi.fn()}
      />
    );
    use();
    expect(screen.getByText(/free use is spent, so this costs one Psionic Energy Dice/)).toBeInTheDocument();
  });

  it('disables Use only when BOTH the free use and the pool are empty', () => {
    render(
      <RestResourceControl
        row={{ ...free, used: 1, remaining: 0 }}
        fallbackRow={{ ...pool, used: 4, remaining: 0 }}
        onChange={vi.fn()}
      />
    );
    expect(screen.getByLabelText(/^Use Telekinetic Movement/)).toBeDisabled();
  });

  it('falls back to the plain count when there is no fallback row', () => {
    render(<RestResourceControl row={free} onChange={vi.fn()} />);
    expect(screen.getByText('1 / 1 remaining')).toBeInTheDocument();
  });
});

describe('RestResourceControl — restoresRow (spend a charge to refill a pool)', () => {
  const regain = {
    key: 'psionic_energy_regain_used', label: 'Regain a Psionic Energy Die (Short Rest)',
    recharge: 'short', total: 1, used: 0, remaining: 1,
  };
  const pool = {
    key: 'psionic_energy_used', label: 'Psionic Energy Dice — d8 (Long Rest)',
    recharge: 'long', total: 4, used: 3, remaining: 1,
  };

  // One save, two counters — the charge is spent and the die comes back together, so a failed
  // save can't leave the character having paid for nothing.
  it('spends its own charge and returns one use to the pool in a single patch', () => {
    const onChange = vi.fn();
    render(<RestResourceControl row={regain} restoresRow={pool} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText(/^Use Regain a Psionic Energy Die/));
    fireEvent.click(screen.getByTestId('rest-use-confirm-button'));
    expect(onChange).toHaveBeenCalledWith({
      psionic_energy_regain_used: 1,
      psionic_energy_used: 2,
    });
  });

  it('never drives the restored pool below zero', () => {
    const onChange = vi.fn();
    render(
      <RestResourceControl
        row={regain} restoresRow={{ ...pool, used: 0, remaining: 4 }} onChange={onChange}
      />
    );
    fireEvent.click(screen.getByLabelText(/^Use Regain a Psionic Energy Die/));
    fireEvent.click(screen.getByTestId('rest-use-confirm-button'));
    expect(onChange).toHaveBeenCalledWith({
      psionic_energy_regain_used: 1,
      psionic_energy_used: 0,
    });
  });

  it('tells the player what the use gives back', () => {
    render(<RestResourceControl row={regain} restoresRow={pool} onChange={vi.fn()} />);
    fireEvent.click(screen.getByLabelText(/^Use Regain a Psionic Energy Die/));
    expect(screen.getByText(/returns one Psionic Energy Dice/)).toBeInTheDocument();
  });

  it('is spent once and then disabled — it is a once-per-rest charge', () => {
    render(
      <RestResourceControl
        row={{ ...regain, used: 1, remaining: 0 }} restoresRow={pool} onChange={vi.fn()}
      />
    );
    expect(screen.getByLabelText(/^Use Regain a Psionic Energy Die/)).toBeDisabled();
  });
});

describe('shortResourceLabel', () => {
  it('strips the em-dash qualifier and the recharge parenthetical', () => {
    expect(shortResourceLabel('Psionic Energy Dice — d8 (Long Rest)')).toBe('Psionic Energy Dice');
    expect(shortResourceLabel('Telekinetic Movement — free use (Short Rest)')).toBe('Telekinetic Movement');
  });

  it('leaves a plain label alone', () => {
    expect(shortResourceLabel('Second Wind')).toBe('Second Wind');
    expect(shortResourceLabel()).toBe('');
  });
});

// A resource whose charge belongs to an ACTIVE EFFECT. Found in QA: the Action Economy card
// spent the charge and switched the effect on in one patch, but the identical row on the sheet's
// rest tracker was a plain counter — so pressing Use there left `channel_rune_frost_used: 1` with
// `active_effects: []`: a charge spent, no effect, and none of the +2 the player paid for.
describe('RestResourceControl — a charge that powers an active effect', () => {
  const frostRow = {
    key: 'channel_rune_frost_used',
    label: 'Channel Rune: Frost (Short Rest)',
    used: 0,
    total: 1,
    remaining: 1,
    recharge: 'short',
  };
  const frostEffect = { key: 'channel_rune_frost', label: 'Channel Rune: Frost', resourceKey: 'channel_rune_frost_used' };

  const renderControl = (props = {}) => {
    const onChange = vi.fn();
    render(
      <RestResourceControl
        row={frostRow}
        activeEffect={frostEffect}
        characterData={{}}
        onChange={onChange}
        {...props}
      />
    );
    return onChange;
  };

  it('spends the charge AND switches the effect on in ONE patch', () => {
    const onChange = renderControl();
    fireEvent.click(screen.getByLabelText('Use Channel Rune: Frost (Short Rest)'));
    fireEvent.click(screen.getByTestId('rest-use-confirm-button'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      channel_rune_frost_used: 1,
      active_effects: ['channel_rune_frost'],
    });
  });

  it('keeps any effect already running rather than replacing the list', () => {
    const onChange = renderControl({ characterData: { active_effects: ['giants_might'] } });
    fireEvent.click(screen.getByLabelText('Use Channel Rune: Frost (Short Rest)'));
    fireEvent.click(screen.getByTestId('rest-use-confirm-button'));
    expect(onChange).toHaveBeenCalledWith({
      channel_rune_frost_used: 1,
      active_effects: ['giants_might', 'channel_rune_frost'],
    });
  });

  it('says what Use is about to do before the player commits', () => {
    renderControl();
    fireEvent.click(screen.getByLabelText('Use Channel Rune: Frost (Short Rest)'));
    expect(screen.getByText(/switches Channel Rune: Frost on/i)).toBeInTheDocument();
  });

  it('reads Active now and offers End once it is running', () => {
    const onChange = renderControl({
      row: { ...frostRow, used: 1, remaining: 0 },
      characterData: { active_effects: ['channel_rune_frost'] },
    });
    expect(screen.getByTestId('rest-effect-active-channel_rune_frost')).toHaveTextContent('Active now');
    fireEvent.click(screen.getByTestId('rest-effect-end-channel_rune_frost'));
    // Ending never refunds the charge.
    expect(onChange).toHaveBeenCalledWith({ active_effects: [] });
  });

  it('offers End even with the pool empty — the Use button would be disabled there', () => {
    renderControl({
      row: { ...frostRow, used: 1, remaining: 0 },
      characterData: { active_effects: ['channel_rune_frost'] },
    });
    expect(screen.queryByLabelText('Use Channel Rune: Frost (Short Rest)')).not.toBeInTheDocument();
    expect(screen.getByTestId('rest-effect-end-channel_rune_frost')).toBeEnabled();
  });

  it('leaves an ordinary resource alone — no effect key, no active_effects in the patch', () => {
    const onChange = vi.fn();
    render(
      <RestResourceControl
        row={{ key: 'second_wind_used', label: 'Second Wind', used: 0, total: 1, remaining: 1, recharge: 'short' }}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByLabelText('Use Second Wind'));
    fireEvent.click(screen.getByTestId('rest-use-confirm-button'));
    expect(onChange).toHaveBeenCalledWith({ second_wind_used: 1 });
  });
});

// The tracker derives the effect from the effects table rather than from config data, so no
// row carrying an effect's charge can be left as a plain counter by omission.
describe('RestResourceTracker — effect rows are wired automatically', () => {
  const resources = [
    { key: 'giants_might_used', label: "Giant's Might", total: () => 3, recharge: 'long', minLevel: 3 },
    { key: 'second_wind_used', label: 'Second Wind', total: () => 1, recharge: 'short', minLevel: 1 },
  ];

  it("starts Giant's Might from the tracker row, with no per-row config", () => {
    const onChange = vi.fn();
    render(
      <RestResourceTracker resources={resources} level={10} data={{}} scores={{}} onChange={onChange} />
    );
    fireEvent.click(screen.getByLabelText("Use Giant's Might"));
    fireEvent.click(screen.getByTestId('rest-use-confirm-button'));
    expect(onChange).toHaveBeenCalledWith({ giants_might_used: 1, active_effects: ['giants_might'] });
  });

  it('leaves Second Wind a plain counter', () => {
    const onChange = vi.fn();
    render(
      <RestResourceTracker resources={resources} level={10} data={{}} scores={{}} onChange={onChange} />
    );
    fireEvent.click(screen.getByLabelText('Use Second Wind'));
    fireEvent.click(screen.getByTestId('rest-use-confirm-button'));
    expect(onChange).toHaveBeenCalledWith({ second_wind_used: 1 });
  });
});

// Fighting Spirit's start-up write: the tracker row must hand out the temporary hit points too,
// not only the Action Economy card — two spend points, one rule (toggleEffectPatch).
describe('RestResourceTracker — Samurai Fighting Spirit writes its temp HP', () => {
  const resources = [
    { key: 'fighting_spirit_used', label: 'Fighting Spirit (Long Rest)', total: () => 3, recharge: 'long', minLevel: 3 },
  ];

  it('spends the charge, switches it on and writes the level-scaled temp HP in one patch', () => {
    const onChange = vi.fn();
    render(<RestResourceTracker resources={resources} level={10} data={{}} scores={{}} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Use Fighting Spirit (Long Rest)'));
    fireEvent.click(screen.getByTestId('rest-use-confirm-button'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      fighting_spirit_used: 1, active_effects: ['fighting_spirit'], temp_hp: 10,
    });
  });

  it('keeps a larger temp HP pool the character already has', () => {
    const onChange = vi.fn();
    render(<RestResourceTracker resources={resources} level={3} data={{ temp_hp: 9 }} scores={{}} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Use Fighting Spirit (Long Rest)'));
    fireEvent.click(screen.getByTestId('rest-use-confirm-button'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ temp_hp: 9 }));
  });
});

// Phone layout (responsive T7): the count buttons grow on a touchscreen, and a row carrying a Use
// control wraps so a wide control drops under the text instead of squeezing it to one word a line.
describe('Use controls on a phone', () => {
  const row = { key: 'second_wind_used', label: 'Second Wind', recharge: 'short', total: 1, used: 0, remaining: 1 };

  it('the Use button and the GM − are 36px on a touchscreen', () => {
    render(<RestResourceControl row={{ ...row, used: 1, remaining: 0 }} onChange={vi.fn()} isGm />);
    expect(screen.getByLabelText('Use Second Wind')).toHaveClass('pointer-coarse:h-9');
    expect(screen.getByLabelText('Recover Second Wind')).toHaveClass('pointer-coarse:h-9', 'pointer-coarse:w-9');
  });

  it('the stepper buttons are 36px on a touchscreen', () => {
    render(<RestUseSteppers usedKey="rages_used" used={1} total={3} label="Rage" onChange={vi.fn()} isGm />);
    expect(screen.getByLabelText('Use Rage')).toHaveClass('pointer-coarse:h-9', 'pointer-coarse:w-9');
    expect(screen.getByLabelText('Recover Rage')).toHaveClass('pointer-coarse:h-9', 'pointer-coarse:w-9');
  });

  it('USE_ROW wraps and keeps the text column at least 10rem', () => {
    expect(USE_ROW).toContain('flex-wrap');
    expect(USE_ROW_BODY).toContain('basis-40');
    expect(USE_ROW_BODY).toContain('flex-1');
  });

  it('a tracker row uses the wrapping layout', () => {
    render(<RestResourceTracker resources={[{ key: 'second_wind_used', label: 'Second Wind', recharge: 'short', total: () => 1 }]} level={1} data={{}} onChange={vi.fn()} />);
    const r = screen.getByTestId('rest-resource-second_wind_used');
    expect(r).toHaveClass('flex-wrap');
    expect(r.firstElementChild).toHaveClass('basis-40');
  });

  it('a two-cost count keeps each cost whole, so a narrow screen breaks between them', () => {
    const pool = { key: 'psionic_energy_used', label: 'Psionic Energy Dice — d8 (Long Rest)', recharge: 'long', total: 4, used: 0, remaining: 4 };
    render(<RestResourceControl row={row} fallbackRow={pool} onChange={vi.fn()} />);
    expect(screen.getByText('Free use 1 / 1')).toHaveClass('whitespace-nowrap');
    expect(screen.getByText('Psionic Energy Dice 4 / 4')).toHaveClass('whitespace-nowrap');
  });
});
