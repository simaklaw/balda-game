import { describe, expect, it } from 'vitest';
import { mapKey } from '../src/a11y';

const k = (key: string, code = '', extra: object = {}) => mapKey({ key, code, ...extra });

describe('физическая клавиатура', () => {
  it('кириллица вводится как есть, регистр не важен', () => {
    expect(k('а', 'KeyF')).toEqual({ kind: 'letter', letter: 'а' });
    expect(k('Ж', 'Semicolon')).toEqual({ kind: 'letter', letter: 'ж' });
    expect(k('ё', 'Backquote')).toEqual({ kind: 'letter', letter: 'ё' });
  });
  it('латинская раскладка переводится по физической клавише', () => {
    expect(k('q', 'KeyQ')).toEqual({ kind: 'letter', letter: 'й' });
    expect(k('f', 'KeyF')).toEqual({ kind: 'letter', letter: 'а' });
    expect(k(',', 'Comma')).toEqual({ kind: 'letter', letter: 'б' });
    expect(k('1', 'Digit1')).toBeNull();
    expect(k('[', 'BracketLeft')).toEqual({ kind: 'letter', letter: 'х' });
  });
  it('управляющие клавиши', () => {
    expect(k('Enter')).toEqual({ kind: 'submit' });
    expect(k('Escape')).toEqual({ kind: 'cancel' });
    expect(k('Backspace')).toEqual({ kind: 'cancel' });
  });
  it('сочетания с модификаторами и прочие клавиши игнорируются', () => {
    expect(k('c', 'KeyC', { ctrlKey: true })).toBeNull();
    expect(k('1', 'Digit1')).toBeNull();
    expect(k('Tab')).toBeNull();
  });
});
