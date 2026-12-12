import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { stubBackend } from '../test/backend';
import { TitleBar } from './TitleBar';

afterEach(cleanup);

function showWindow(platform: string) {
  const runtime = {
    Environment: async () => ({ platform }),
    WindowIsMaximised: vi.fn(async () => false),
    WindowIsFullscreen: vi.fn(async () => false),
    WindowMinimise: vi.fn(),
    WindowToggleMaximise: vi.fn(),
    Quit: vi.fn(),
  };
  vi.stubGlobal('runtime', runtime);
  render(
    <TitleBar>
      <nav>
        <button>账号</button>
      </nav>
    </TitleBar>,
  );
  return runtime;
}

it.each(['windows', 'linux'])(
  '%s 窗口按钮和双击区域分别处理，进入全屏时隐藏窗口按钮',
  async (platform) => {
    const runtime = showWindow(platform);
    fireEvent.click(await screen.findByLabelText('最小化'));
    expect(runtime.WindowMinimise).toHaveBeenCalledOnce();
    fireEvent.doubleClick(screen.getByText('账号'));
    expect(runtime.WindowToggleMaximise).not.toHaveBeenCalled();
    fireEvent.doubleClick(screen.getByRole('banner'));
    expect(runtime.WindowToggleMaximise).toHaveBeenCalledOnce();
    runtime.WindowIsMaximised.mockResolvedValue(true);
    fireEvent.resize(window);
    fireEvent.click(await screen.findByLabelText('还原窗口'));
    expect(runtime.WindowToggleMaximise).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByLabelText('关闭窗口'));
    expect(runtime.Quit).toHaveBeenCalledOnce();
    runtime.WindowIsFullscreen.mockResolvedValue(true);
    fireEvent.resize(window);
    await waitFor(() => expect(screen.queryByLabelText('窗口控制')).toBeNull());
  },
);

it('macOS 使用原生窗口控制，双击标题栏交给系统偏好处理', async () => {
  const TitlebarDoubleClick = vi.fn(async () => {});
  stubBackend({ TitlebarDoubleClick });
  showWindow('darwin');
  const title = screen.getByRole('banner');
  await waitFor(() => expect(title.dataset.platform).toBe('darwin'));
  expect(screen.queryByLabelText('窗口控制')).toBeNull();
  fireEvent.doubleClick(title);
  expect(TitlebarDoubleClick).toHaveBeenCalledOnce();
});
