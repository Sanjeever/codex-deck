import type { ReactNode } from 'react';
import { Dialog as DialogRoot, DialogContent } from '../components/ui/dialog';
import type {
  Account,
  AuthImportPreview,
  BackupFile,
  ResetRequest,
  RestorePreview,
  SessionSummary,
  State,
} from '../bridge/api';
import { privateText } from '../accounts/accounts';
import type { RunOperation } from '../app/useDeckController';
import { AccountDialogs } from './AccountDialogs';
import { BackupDialogs } from './BackupDialogs';
import { CreditDialogs } from './CreditDialogs';
import { SettingsDialog } from './SettingsDialog';
import type { SettingsTab } from './useSettingsDraft';
import { UpdateDialog } from './UpdateDialog';
import { ResumeSessionDialog } from './ResumeSessionDialog';

export type Dialog =
  | { kind: 'resume'; session: SessionSummary }
  | { kind: 'settings'; tab?: SettingsTab }
  | { kind: 'update' }
  | { kind: 'backups'; files: BackupFile[] }
  | { kind: 'login'; id: string }
  | { kind: 'import'; preview: AuthImportPreview }
  | { kind: 'export'; account: Account }
  | { kind: 'alias'; account: Account }
  | { kind: 'delete'; account: Account }
  | { kind: 'switch'; account: Account }
  | { kind: 'credits'; account: Account }
  | { kind: 'consume'; account: Account; request: ResetRequest }
  | { kind: 'restore'; preview: RestorePreview; files: BackupFile[] };

export interface DialogProps {
  state: State;
  busy: string;
  run: RunOperation;
  onClose: () => Promise<void>;
  setDialog: (dialog: Dialog | null) => void;
}

interface DialogHostProps extends DialogProps {
  dialog: Dialog | null;
  prepareCredit: (account: Account, creditID?: string) => void;
}

export function DialogHost({ dialog, prepareCredit, ...props }: DialogHostProps) {
  let content: ReactNode = null;
  switch (dialog?.kind) {
    case 'resume':
      content = <ResumeSessionDialog {...props} session={dialog.session} />;
      break;
    case 'settings':
      return (
        <SettingsDialog
          {...props}
          initialTab={dialog.tab}
          safeText={(value) =>
            privateText(value, props.state.preferences.privacy, props.state.accounts)
          }
          onBackups={(files) => props.setDialog({ kind: 'backups', files })}
          onUpdate={() => props.setDialog({ kind: 'update' })}
        />
      );
    case 'update':
      content = <UpdateDialog {...props} />;
      break;
    case 'login':
    case 'alias':
    case 'delete':
    case 'switch':
    case 'import':
    case 'export':
      content = <AccountDialogs {...props} dialog={dialog} />;
      break;
    case 'backups':
    case 'restore':
      content = <BackupDialogs {...props} dialog={dialog} />;
      break;
    case 'consume':
    case 'credits':
      content = <CreditDialogs {...props} dialog={dialog} prepareCredit={prepareCredit} />;
      break;
  }
  const installing = dialog?.kind === 'update' && !!props.state.update.phase;
  return (
    <DialogRoot
      open={!!dialog}
      onOpenChange={(open) => {
        if (!open) void props.onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className={
          dialog?.kind === 'credits' || dialog?.kind === 'backups' ? 'sm:max-w-2xl' : 'sm:max-w-md'
        }
        onInteractOutside={(e) => {
          if (props.busy || installing) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (installing || (props.busy && dialog?.kind !== 'login')) e.preventDefault();
        }}
      >
        {content}
      </DialogContent>
    </DialogRoot>
  );
}
