import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DataTable, DialogProvider, FilePicker, Tabs, useConfirm, usePrompt } from '.';

describe('DialogProvider', () => {
  function Harness({ onResult }: { onResult: (v: unknown) => void }) {
    const confirm = useConfirm();
    const prompt = usePrompt();
    return (
      <>
        <button onClick={async () => onResult(await confirm({ title: 'לסיים את השיעור?', confirmLabel: 'סיום', danger: true }))}>confirm</button>
        <button onClick={async () => onResult(await prompt({ title: 'הסרה', label: 'סיבה', defaultValue: 'לא נמצא בכיתה' }))}>prompt</button>
      </>
    );
  }
  const setup = () => {
    const onResult = vi.fn();
    render(
      <DialogProvider>
        <Harness onResult={onResult} />
      </DialogProvider>,
    );
    return onResult;
  };

  it('resolves a confirm to true on the confirm button and false on cancel', async () => {
    const onResult = setup();
    await userEvent.click(screen.getByText('confirm'));
    expect(screen.getByRole('heading', { name: 'לסיים את השיעור?' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'סיום' }));
    expect(onResult).toHaveBeenLastCalledWith(true);

    await userEvent.click(screen.getByText('confirm'));
    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(onResult).toHaveBeenLastCalledWith(false);
  });

  it('resolves a prompt to the trimmed text, or null when cancelled', async () => {
    const onResult = setup();
    await userEvent.click(screen.getByText('prompt'));
    const input = screen.getByLabelText('סיבה');
    await userEvent.clear(input);
    await userEvent.type(input, '  יצא מוקדם ');
    await userEvent.click(screen.getByRole('button', { name: 'אישור' }));
    expect(onResult).toHaveBeenLastCalledWith('יצא מוקדם');

    await userEvent.click(screen.getByText('prompt'));
    await userEvent.click(screen.getByRole('button', { name: 'סגירה' }));
    expect(onResult).toHaveBeenLastCalledWith(null);
  });
});

describe('DataTable', () => {
  const columns = [{ header: 'שם', cell: (r: { name: string }) => r.name }];

  it('shows a skeleton, not the empty message, while loading', () => {
    render(<DataTable columns={columns} rows={[]} rowKey={(r) => r.name} loading empty="אין עדיין נרשמים" />);
    expect(screen.getByLabelText('טוען')).toBeTruthy();
    expect(screen.queryByText('אין עדיין נרשמים')).toBeNull();
  });

  it('shows the empty message after loading, and rows when there are some', () => {
    const { rerender } = render(<DataTable columns={columns} rows={[]} rowKey={(r) => r.name} empty="אין עדיין נרשמים" />);
    expect(screen.getByText('אין עדיין נרשמים')).toBeTruthy();
    rerender(<DataTable columns={columns} rows={[{ name: 'דנה' }]} rowKey={(r) => r.name} empty="אין עדיין נרשמים" />);
    expect(screen.getByRole('cell', { name: 'דנה' })).toBeTruthy();
  });
});

describe('Tabs', () => {
  function Harness() {
    const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
    return (
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'a', label: 'נוכחות' },
          { id: 'b', label: 'שאלות' },
          { id: 'c', label: 'חומרים' },
        ]}
      />
    );
  }

  it('moves to the next tab with the left arrow (RTL) and wraps around', async () => {
    render(<Harness />);
    screen.getByRole('tab', { name: 'נוכחות' }).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'שאלות' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'שאלות' }));
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'חומרים' }).getAttribute('aria-selected')).toBe('true');
  });

  it('keeps only the selected tab in the tab order', () => {
    render(<Harness />);
    expect(screen.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([0, -1, -1]);
  });
});

describe('FilePicker', () => {
  it('hands over the chosen file and can pick the same file again', async () => {
    const onFile = vi.fn();
    render(<FilePicker label="צילום כיתה" accept="image/*" onFile={onFile} />);
    const input = screen.getByLabelText('צילום כיתה') as HTMLInputElement;
    const file = new File(['x'], 'class.jpg', { type: 'image/jpeg' });
    await act(() => userEvent.upload(input, file));
    expect(onFile).toHaveBeenCalledWith(file);
    expect(input.value).toBe('');
  });
});
