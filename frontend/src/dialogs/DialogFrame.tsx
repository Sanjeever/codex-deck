import { t } from '../i18n';
import type { ReactNode } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { DialogHeader, DialogTitle, DialogFooter } from '../components/ui/dialog';
import { Spinner } from '../components/ui/spinner';

interface DialogFrameProps {
  title: string;
  busy: string;
  onClose: () => Promise<void>;
  children: ReactNode;
  actions?: ReactNode;
  closeLabel?: string;
}

export function DialogFrame({
  title,
  busy,
  onClose,
  children,
  actions,
  closeLabel = t('common:cancel'),
}: DialogFrameProps) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4 overflow-y-auto min-h-0">
        {children}
        {busy && (
          <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner />
            {busy}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" disabled={!!busy} onClick={() => void onClose()}>
          {closeLabel}
        </Button>
        {actions}
      </DialogFooter>
    </>
  );
}

export function Field({
  label,
  value,
  onChange,
  type = 'text',
  disabled = false,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'password' | 'url';
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <Label className="grid w-full gap-2">
      {label}
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        type={type}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
      />
    </Label>
  );
}
