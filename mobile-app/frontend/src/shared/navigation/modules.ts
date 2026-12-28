import type { StaffRole } from '@ruby/business-rules';
import type { IconName } from '@ruby/design';
import type { View } from './useView';

export interface Module {
  readonly view: View;
  readonly name: string;
  readonly icon: IconName;
  readonly isForManagers?: boolean;
}

/** The same parts, names and permissions as on the counter. Staff and Activity are tabs of its settings. */
const modules: readonly Module[] = [
  { view: 'menu', name: 'Sale', icon: 'sale' },
  { view: 'orders', name: 'Orders', icon: 'orders' },
  { view: 'dashboard', name: 'Dashboard', icon: 'dashboard', isForManagers: true },
  { view: 'products', name: 'Products', icon: 'products', isForManagers: true },
  { view: 'stock', name: 'Stock', icon: 'stock' },
  { view: 'shift', name: 'Shift', icon: 'shift' },
  { view: 'staff', name: 'Staff', icon: 'staff', isForManagers: true },
  { view: 'activity', name: 'Activity', icon: 'activity', isForManagers: true },
  { view: 'settings', name: 'Settings', icon: 'settings', isForManagers: true },
];

export const modulesFor = (role: StaffRole): readonly Module[] =>
  modules.filter((module) => role === 'manager' || module.isForManagers !== true);

/** False for a manager's screen that is still in the address while a cashier is signed in. */
export const isOpenFor = (view: View, role: StaffRole): boolean =>
  !modules.some((module) => module.view === view) || modulesFor(role).some((module) => module.view === view);
