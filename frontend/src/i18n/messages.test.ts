import { expect, it } from 'vitest';
import i18n, { errorText } from './index';

it('按当前语言显示错误并保留插值中的原文', async () => {
  const failure = { code: 'DownloadBackup', params: { value: '403' } };
  expect(errorText(failure)).toBe('WebDAV 下载失败: HTTP 403');
  await i18n.changeLanguage('en');
  expect(errorText(failure)).toBe('WebDAV download failed: HTTP 403');
  expect(errorText({ code: 'ReadConfig', params: { value: '配置 {{path}}' } })).toContain(
    '配置 {{path}}',
  );
  expect(errorText('Service unavailable')).toBe('Service unavailable');
});
