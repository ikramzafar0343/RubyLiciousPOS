import { isIPv4 } from 'node:net';
import { RuleError } from '@ruby/business-rules';

const usualPort = 9_100;

/**
 * Reads "192.168.1.50" or "192.168.1.50:9100". Only a private address inside the shop is allowed, so receipts can
 * never be sent to the internet (PRN-08).
 */
export function readPrinterAddress(typed: string): { readonly host: string; readonly port: number } {
  const [host = '', port = String(usualPort), ...rest] = typed.split(':');
  const number = /^[0-9]{1,5}$/.test(port) ? Number(port) : 0;
  if (rest.length > 0 || !isPrivate(host) || number < 1 || number > 65_535) {
    throw new RuleError('printerAddressInvalid', 'Type the address of the printer in the shop, such as 192.168.1.50');
  }
  return { host, port: number };
}

function isPrivate(host: string): boolean {
  if (!isIPv4(host)) return false;
  const [first = 0, second = 0] = host.split('.').map(Number);
  return (
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    // This PC itself, for a printer program that runs here.
    host === '127.0.0.1'
  );
}
