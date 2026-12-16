// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Button } from '../button';

describe('Button', () => {
  it('memakai type="button" secara default agar tidak memicu submit form', () => {
    render(<Button>Simpan</Button>);

    const button = screen.getByRole('button', { name: 'Simpan' });
    expect(button).toHaveAttribute('type', 'button');
  });

  it('menghormati type="submit" dan type="reset" yang diberikan eksplisit', () => {
    const { rerender } = render(<Button type="submit">Kirim</Button>);
    expect(screen.getByRole('button', { name: 'Kirim' })).toHaveAttribute('type', 'submit');

    rerender(<Button type="reset">Reset</Button>);
    expect(screen.getByRole('button', { name: 'Reset' })).toHaveAttribute('type', 'reset');
  });

  it('menonaktifkan tombol saat disabled dan tidak memanggil handler', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <Button disabled onClick={onClick}>
        Nonaktif
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Nonaktif' });
    expect(button).toBeDisabled();

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('saat loading menampilkan spinner, disabled, aria-busy, dan mengabaikan klik ganda', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <Button loading onClick={onClick}>
        Tambahkan
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Tambahkan' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('.animate-spin')).not.toBeNull();

    await user.dblClick(button);
    expect(onClick).not.toHaveBeenCalled();

    rerender(
      <Button onClick={onClick}>
        Tambahkan
      </Button>,
    );

    const activeButton = screen.getByRole('button', { name: 'Tambahkan' });
    expect(activeButton).toBeEnabled();
    expect(activeButton).not.toHaveAttribute('aria-busy');
    expect(activeButton.querySelector('.animate-spin')).toBeNull();

    await user.dblClick(activeButton);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('menyembunyikan leadingIcon ketika loading untuk memberi ruang spinner', () => {
    render(
      <Button loading leadingIcon={<span data-testid="leading-icon">+</span>}>
        Proses
      </Button>,
    );

    expect(screen.queryByTestId('leading-icon')).not.toBeInTheDocument();
  });
});
