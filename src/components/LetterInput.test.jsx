// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import LetterInput from './LetterInput';

afterEach(cleanup);

const setup = () => {
  const onChange = vi.fn();
  const onAdvance = vi.fn();
  render(<LetterInput ariaLabel="Letter" onChange={onChange} onAdvance={onAdvance} onBackspace={() => {}} />);
  return { box: screen.getByLabelText('Letter'), onChange, onAdvance };
};

describe('LetterInput', () => {
  it('keeps a capital letter as typed and moves on', () => {
    const { box, onChange, onAdvance } = setup();
    fireEvent.change(box, { target: { value: 'K' } });
    expect(onChange).toHaveBeenCalledWith('K');
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it('still accepts lowercase and the apostrophe', () => {
    const { box, onChange } = setup();
    fireEvent.change(box, { target: { value: 'k' } });
    fireEvent.change(box, { target: { value: "'" } });
    expect(onChange).toHaveBeenNthCalledWith(1, 'k');
    expect(onChange).toHaveBeenNthCalledWith(2, "'");
  });

  it('rejects digits and symbols', () => {
    const { box, onChange } = setup();
    fireEvent.change(box, { target: { value: '7' } });
    fireEvent.change(box, { target: { value: '!' } });
    expect(onChange).not.toHaveBeenCalled();
  });
});
