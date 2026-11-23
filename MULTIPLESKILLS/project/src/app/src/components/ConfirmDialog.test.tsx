import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import ConfirmDialog from './ConfirmDialog';

function Harness({ onConfirm = () => {}, onCancel = () => {} }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <ConfirmDialog
        open={open}
        title="Delete it?"
        message="Gone forever."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { onConfirm(); setOpen(false); }}
        onCancel={() => { onCancel(); setOpen(false); }}
      />
    </>
  );
}

it('moves focus in, cancels on Escape and restores focus', async () => {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(<Harness onCancel={onCancel} onConfirm={onConfirm} />);
  const opener = screen.getByRole('button', { name: 'Open' });
  await userEvent.click(opener);
  const dialog = screen.getByRole('alertdialog', { name: 'Delete it?' });
  expect(dialog).toHaveAccessibleDescription('Gone forever.');
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onConfirm).not.toHaveBeenCalled();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

it('confirms', async () => {
  const onConfirm = vi.fn();
  render(<Harness onConfirm={onConfirm} />);
  await userEvent.click(screen.getByRole('button', { name: 'Open' }));
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(onConfirm).toHaveBeenCalledOnce();
});
