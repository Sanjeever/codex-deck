import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import enBackend from '../../../internal/message/en.json';
import zhBackend from '../../../internal/message/zh-CN.json';
import enAccounts from './locales/en/accounts.json';
import enBackup from './locales/en/backup.json';
import enCommon from './locales/en/common.json';
import enSessions from './locales/en/sessions.json';
import enInsights from './locales/en/insights.json';
import enSettings from './locales/en/settings.json';
import enUpdate from './locales/en/update.json';
import zhAccounts from './locales/zh-CN/accounts.json';
import zhBackup from './locales/zh-CN/backup.json';
import zhCommon from './locales/zh-CN/common.json';
import zhSessions from './locales/zh-CN/sessions.json';
import zhInsights from './locales/zh-CN/insights.json';
import zhSettings from './locales/zh-CN/settings.json';
import zhUpdate from './locales/zh-CN/update.json';

const resources = {
  en: {
    backend: enBackend,
    accounts: enAccounts,
    backup: enBackup,
    common: enCommon,
    sessions: enSessions,
    insights: enInsights,
    settings: enSettings,
    update: enUpdate,
  },
  'zh-CN': {
    backend: zhBackend,
    accounts: zhAccounts,
    backup: zhBackup,
    common: zhCommon,
    sessions: zhSessions,
    insights: zhInsights,
    settings: zhSettings,
    update: zhUpdate,
  },
};
export type Locale = keyof typeof resources;
export type Language = 'auto' | Locale;
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: typeof resources.en;
  }
}
i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language;
});
void i18n.use(initReactI18next).init({
  resources,
  lng: navigator.language.startsWith('zh') ? 'zh-CN' : 'en',
  fallbackLng: 'en',
  defaultNS: 'common',
  initAsync: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});
export const t = i18n.t.bind(i18n);
export const locale = () => i18n.language;
export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error &&
    'code' in error &&
    'params' in error &&
    typeof error.code === 'string' &&
    Object.hasOwn(enBackend, error.code)
  ) {
    const key = error.code as keyof typeof enBackend;
    return t(`backend:${key}`, { replace: error.params as Record<string, string> });
  }
  return String(error);
}
export default i18n;
