import { fireEvent } from '@testing-library/react';

// 菜单在 pointerdown 展开，标签页在 mousedown 激活。
export function pressControl(target: HTMLElement) {
  if (fireEvent.pointerDown(target, { button: 0 })) fireEvent.mouseDown(target, { button: 0 });
  fireEvent.pointerUp(target, { button: 0 });
  fireEvent.mouseUp(target, { button: 0 });
  fireEvent.click(target);
}
