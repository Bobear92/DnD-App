import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import EditableImage from './EditableImage';

const setup = (props) => render(<EditableImage name="The Council" noun="emblem" testId="box" {...props} />);
const png = (size) => {
  const file = new File(['x'], 'e.png', { type: 'image/png' });
  if (size) Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('EditableImage', () => {
  it('a click shows the picture large, for a reader who cannot change it', async () => {
    setup({ src: '/e.png' });
    fireEvent.click(screen.getByTestId('box'));
    expect(await screen.findByAltText('The Council emblem, enlarged')).toBeInTheDocument();
    expect(screen.queryByText('Change emblem')).toBeNull();
    expect(screen.queryByText('Remove')).toBeNull();
  });

  it('with no picture there is nothing to enlarge and, for a reader, nothing to upload', () => {
    setup({ src: null });
    fireEvent.click(screen.getByTestId('box'));
    expect(screen.queryByAltText(/enlarged/)).toBeNull();
    expect(screen.queryByText('Upload emblem')).toBeNull();
  });

  it('uploads a chosen file and a dropped one', async () => {
    const onUpload = vi.fn().mockResolvedValue();
    setup({ src: null, canChange: true, onUpload });
    const chosen = png();
    fireEvent.change(screen.getByLabelText('The Council emblem file'), { target: { files: [chosen] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(chosen));
    const dropped = png();
    fireEvent.drop(screen.getByTestId('box'), { dataTransfer: { files: [dropped] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
    expect(onUpload.mock.calls[1][0]).toBe(dropped);
  });

  it('ignores a drop from a reader who cannot change it', () => {
    const onUpload = vi.fn();
    setup({ src: null, onUpload });
    fireEvent.drop(screen.getByTestId('box'), { dataTransfer: { files: [png()] } });
    expect(onUpload).not.toHaveBeenCalled();
  });

  it('refuses a file over 10 MB without uploading it', () => {
    const onUpload = vi.fn();
    setup({ src: null, canChange: true, onUpload });
    fireEvent.change(screen.getByLabelText('The Council emblem file'), { target: { files: [png(11 * 1024 * 1024)] } });
    expect(screen.getByText('Image must be under 10 MB.')).toBeInTheDocument();
    expect(onUpload).not.toHaveBeenCalled();
  });

  it("shows the server's reason when an upload or a removal fails", async () => {
    setup({
      src: '/e.png', canChange: true,
      onUpload: vi.fn().mockRejectedValue({ response: { data: { detail: 'Only images' } } }),
      onRemove: vi.fn().mockRejectedValue(new Error('x')),
    });
    fireEvent.change(screen.getByLabelText('The Council emblem file'), { target: { files: [png()] } });
    expect(await screen.findByText('Only images')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Remove'));
    expect(await screen.findByText('Failed to remove image.')).toBeInTheDocument();
  });
});
