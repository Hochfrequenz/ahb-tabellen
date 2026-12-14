import { TestBed } from '@angular/core/testing';
import { MigNode } from '../../core/api';
import { MigTreeState } from './mig-tree-state.service';

const node = (key: string, children: MigNode[] = []): MigNode => ({
  type: children.length ? 'segment_group' : 'segment',
  key,
  name: key,
  statusStd: 'M',
  statusSpecification: 'M',
  children,
});

describe('MigTreeState keyboard navigation', () => {
  const rff = node('RFF');
  const dtm = node('DTM');
  const sg1 = node('SG1', [rff, dtm]);
  const unh = node('UNH');
  const unt = node('UNT');
  let state: MigTreeState;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [MigTreeState] });
    state = TestBed.inject(MigTreeState);
    state.roots.set([unh, sg1, unt]);
  });

  /** Press a key and move the focus where it says, as the page does. */
  const press = (key: string): MigNode | null | undefined => {
    const next = state.navigate(key);
    if (next) state.focused.set(next);
    return next;
  };

  it('starts at the first item and moves over the visible items only', () => {
    expect(state.tabStop()).toBe(unh);
    expect(press('ArrowDown')).toBe(sg1);
    expect(press('ArrowDown')).toBe(unt); // SG1 is closed
    expect(press('ArrowDown')).toBeNull(); // the end
    expect(press('ArrowUp')).toBe(sg1);
    expect(press('Home')).toBe(unh);
    expect(press('End')).toBe(unt);
  });

  it('opens with Right, then goes to the first child; Left goes to the parent, then closes', () => {
    state.focused.set(sg1);
    expect(press('ArrowRight')).toBeNull();
    expect(state.expanded().has(sg1)).toBe(true);
    expect(press('ArrowRight')).toBe(rff);
    expect(press('ArrowDown')).toBe(dtm);
    expect(press('ArrowLeft')).toBe(sg1);
    expect(press('ArrowLeft')).toBeNull();
    expect(state.expanded().has(sg1)).toBe(false);
  });

  it('ignores other keys', () => {
    expect(state.navigate('a')).toBeUndefined();
  });

  it('falls back to the nearest visible ancestor when a collapse hides the focused item', () => {
    state.setExpanded([sg1]);
    state.focused.set(dtm);
    expect(state.tabStop()).toBe(dtm);
    state.setExpanded([]);
    expect(state.tabStop()).toBe(sg1);
  });
});
