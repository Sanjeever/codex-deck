import { fireEvent } from '@testing-library/react';

// 菜单在 pointerdown 展开，标签页在 mousedown 激活。
export function pressControl(target: HTMLElement) {
  // jsdom 无布局，原点与分栏拖动手柄重合。
  const pointer = { button: 0, clientX: 100, clientY: 100 };
  if (fireEvent.pointerDown(target, pointer)) fireEvent.mouseDown(target, pointer);
  fireEvent.pointerUp(target, pointer);
  fireEvent.mouseUp(target, { button: 0 });
  fireEvent.click(target);
}
