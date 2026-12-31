import { describe, expect, it } from 'vitest';
import { bossKeyFromKeyboard, isModifierKey } from './boss-key';

const event = (key: string, modifiers: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }> = {}) => ({
  key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...modifiers,
});

describe('bossKeyFromKeyboard', () => {
  it('把按下的组合转成 Ctrl/Alt/Shift + 字母数字', () => {
    expect(bossKeyFromKeyboard(event('B', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+B');
    expect(bossKeyFromKeyboard(event('b', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+B');
    expect(bossKeyFromKeyboard(event('1', { ctrlKey: true, altKey: true }))).toBe('Ctrl+Alt+1');
    expect(bossKeyFromKeyboard(event('k', { altKey: true, shiftKey: true }))).toBe('Alt+Shift+K');
  });

  it('没有修饰键、只有修饰键、带 Win 键或非字母数字都不录入', () => {
    expect(bossKeyFromKeyboard(event('b'))).toBeNull();
    expect(bossKeyFromKeyboard(event('Shift', { shiftKey: true }))).toBeNull();
    expect(bossKeyFromKeyboard(event('b', { ctrlKey: true, metaKey: true }))).toBeNull();
    expect(bossKeyFromKeyboard(event('!', { ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(bossKeyFromKeyboard(event('中', { altKey: true }))).toBeNull();
  });

  it('识别正在按住的修饰键', () => {
    expect(isModifierKey('Control')).toBe(true);
    expect(isModifierKey('Shift')).toBe(true);
    expect(isModifierKey('Alt')).toBe(true);
    expect(isModifierKey('B')).toBe(false);
  });
});
