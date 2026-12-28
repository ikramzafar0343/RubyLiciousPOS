export type StaffRole = 'cashier' | 'manager';

export type StaffAction =
  | 'createOrder'
  | 'takePayment'
  | 'reprint'
  | 'editUnpaidOrder'
  | 'cancelOrder'
  | 'changePaidOrder'
  | 'refund'
  | 'discountAboveLimit'
  | 'openDrawerWithoutSale'
  | 'changeStock'
  | 'manageMenu'
  | 'viewReports'
  | 'manageStaff'
  | 'manageSettings';

/** `needsManager` means a manager may approve this one action with a PIN. */
export type PermissionResult = 'allowed' | 'needsManager' | 'refused';

const cashierPermissions: Readonly<Record<StaffAction, PermissionResult>> = {
  createOrder: 'allowed',
  takePayment: 'allowed',
  reprint: 'allowed',
  editUnpaidOrder: 'allowed',
  cancelOrder: 'needsManager',
  changePaidOrder: 'needsManager',
  refund: 'needsManager',
  discountAboveLimit: 'needsManager',
  openDrawerWithoutSale: 'needsManager',
  changeStock: 'needsManager',
  manageMenu: 'refused',
  viewReports: 'refused',
  manageStaff: 'refused',
  manageSettings: 'refused',
};

export function checkPermission(role: StaffRole, action: StaffAction): PermissionResult {
  return role === 'manager' ? 'allowed' : cashierPermissions[action];
}
