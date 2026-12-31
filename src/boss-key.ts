/** Keyboard-event → 老板键显示串（Ctrl+Alt+Shift+B 这种，交给 Settings 里的 shortcut() 转成 Electron accelerator）。 */
export interface BossKeyEvent {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey?: boolean;
}

/** 只接受「至少一个 Ctrl/Alt/Shift + 一个字母或数字」；单独按修饰键、无修饰符的裸键都返回 null。 */
export function bossKeyFromKeyboard(event: BossKeyEvent): string | null {
  if (!/^[a-z0-9]$/i.test(event.key) || event.metaKey) return null;
  const modifiers: string[] = [];
  if (event.ctrlKey) modifiers.push('Ctrl');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');
  if (!modifiers.length) return null;
  return [...modifiers, event.key.toUpperCase()].join('+');
}

/** 用户在录入时按下的纯修饰键（等下一个真正的按键）。 */
export function isModifierKey(key: string): boolean {
  return key === 'Control' || key === 'Shift' || key === 'Alt' || key === 'Meta' || key === 'OS';
}
