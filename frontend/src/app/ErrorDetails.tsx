import { t } from '../i18n';
import { Button } from '../components/ui/button';
import { copyToClipboard } from '../bridge/clipboard';

export function ErrorDetails({
  label,
  message,
  busy,
  onAction,
  actionLabel = t('common:retry'),
}: {
  label: string;
  message: string;
  busy: string;
  onAction?: () => void;
  actionLabel?: string;
}) {
  return (
    <details className="error-details">
      <summary>{label}</summary>
      <div className="error-details-body">
        <p className="break-words">{message}</p>
        <div className="flex flex-wrap gap-2">
          {onAction && (
            <Button size="sm" variant="secondary" disabled={!!busy} onClick={onAction}>
              {actionLabel}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void copyToClipboard(message, t('common:errorInfo'))}
          >
            {t('common:copyError')}
          </Button>
        </div>
      </div>
    </details>
  );
}
