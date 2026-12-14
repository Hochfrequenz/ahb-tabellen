import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MigNode } from '../../../../core/api';
import { MigTreeState } from '../../mig-tree-state.service';
import { MigTreeNodeComponent } from './mig-tree-node.component';

const node: MigNode = {
  type: 'segment_group',
  key: 'SG4',
  name: 'Vorgang',
  statusStd: 'M',
  statusSpecification: 'M',
  children: [
    {
      type: 'segment',
      key: 'IDE',
      name: 'Vorgang',
      statusStd: 'M',
      statusSpecification: 'M',
      children: [],
    },
  ],
};

describe('MigTreeNodeComponent', () => {
  let state: MigTreeState;
  let root: HTMLElement;
  let fixture: ComponentFixture<MigTreeNodeComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MigTreeNodeComponent],
      providers: [MigTreeState],
    });
    fixture = TestBed.createComponent(MigTreeNodeComponent);
    fixture.componentRef.setInput('node', node);
    fixture.detectChanges();
    state = TestBed.inject(MigTreeState);
    root = fixture.nativeElement;
  });

  const expander = () => root.querySelector('[data-expander]') as HTMLElement;
  const item = () => root.querySelector('[role="treeitem"]') as HTMLElement;
  it('toggles from the expander without selecting the row', () => {
    const picked = jest.fn();
    fixture.componentInstance.picked.subscribe(picked);
    expander().click();
    expect(state.expanded().has(node)).toBe(true);
    expect(picked).not.toHaveBeenCalled();
  });

  it('has a non-focusable, hidden expander with a 24px target', () => {
    expect(expander().tagName).toBe('SPAN');
    expect(expander().hasAttribute('tabindex')).toBe(false);
    expect(expander().getAttribute('aria-hidden')).toBe('true');
    expect(expander().classList).toContain('w-6');
    expect(expander().classList).toContain('h-6');
  });

  it('is the tab stop of the tree as its first item, and remembers focus', () => {
    state.roots.set([node]);
    fixture.detectChanges();
    expect(item().getAttribute('tabindex')).toBe('0');
    item().dispatchEvent(new FocusEvent('focus'));
    expect(state.focused()).toBe(node);
  });

  it('owns its group, and a click or key in a child item reaches only that item', () => {
    const picked = jest.fn();
    fixture.componentInstance.picked.subscribe(picked);
    state.roots.set([node]);
    state.setExpanded([node]);
    fixture.detectChanges();

    const group = item().querySelector('[role="group"]') as HTMLElement;
    expect(group).not.toBeNull();
    const child = group.querySelector('[role="treeitem"]') as HTMLElement;
    child.querySelector<HTMLElement>('[data-row]')!.click();
    expect(picked).toHaveBeenCalledTimes(1);
    expect(picked).toHaveBeenCalledWith(node.children[0]);

    child.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(picked).toHaveBeenCalledTimes(2);
    expect(picked).toHaveBeenLastCalledWith(node.children[0]);
  });
});
