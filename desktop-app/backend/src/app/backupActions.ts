import { RuleError } from '@ruby/business-rules';
import { inTransaction, isDeviceSetUp, saveBackupFolder } from '@ruby/desktop-database';
import type { RestoreDesk } from '../features/backup/restoreDesk.ts';
import { logActivity } from '../features/staff/approval.ts';
import type { CounterApp } from './counterApp.ts';
import { requirePermission, type Handler } from './handler.ts';

type BackupActionName =
  'registerWithCode' | 'listBackups' | 'openBackup' | 'restoreBackup' | 'makeBackup' | 'chooseBackupFolder';

export const backupActions: { readonly [Name in BackupActionName]: Handler<Name> } = {
  registerWithCode: (app, { code }) => {
    requirePermission(app, 'manageSettings');
    return app.registerWithCode(code);
  },
  listBackups: (app) => requireRestore(app).list(),
  openBackup: (app, { name }) => requireRestore(app).open(name),
  restoreBackup: (app, { staffId, pin }) => requireRestore(app).approve(staffId, pin),
  makeBackup: async (app) => {
    requirePermission(app, 'manageSettings');
    await app.backups?.make('manual');
    return app.backups?.status() ?? null;
  },
  chooseBackupFolder: async (app, { isWanted }) => {
    requirePermission(app, 'manageSettings');
    const folder = isWanted ? await app.chooseFolder() : null;
    if (isWanted && folder === null) return;
    const staff = requirePermission(app, 'manageSettings');
    inTransaction(app.database, () => {
      saveBackupFolder(app.database, folder);
      const detail = folder === null ? 'no second copy' : 'second copy on another disk';
      logActivity(app.database, staff, 'backupFolderChanged', staff.staffId, detail, app.now());
    });
    if (folder !== null) await app.backups?.make('manual');
  },
};

/** A working PC never offers this, so nobody can put old data over today's sales. */
function requireRestore(app: CounterApp): RestoreDesk {
  if (!app.restore || isDeviceSetUp(app.database)) {
    throw new RuleError('restoreNotNeeded', 'A backup can be put back only on a new PC or when the data is damaged');
  }
  return app.restore;
}
