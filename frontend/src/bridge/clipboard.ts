import { t } from '../i18n';
import { notify } from '../notifications/Notifications';

export async function copyToClipboard(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify('success', t('common:copied', { label }));
  } catch (error) {
    notify('error', t('common:copyFailed'), error instanceof Error ? error.message : String(error));
  }
}
