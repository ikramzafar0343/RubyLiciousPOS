import { promisify } from 'node:util';
import type { Spooler } from './windowsPrinter.ts';

const printerInfoLevel = 2;
/** Where the numbers stand in PRINTER_INFO_2W and JOB_INFO_1W of 64-bit Windows, after 13 and 6 addresses. */
const attributesAt = 104;
const printerStatusAt = 124;
const jobStatusAt = 56;
const deleteJob = 5;
const infoBytes = 64 * 1_024;

/** Runs one Windows function on a helper thread, so a slow printer never freezes the screen. */
type Call = (...values: readonly unknown[]) => Promise<unknown>;

/** Joins the app to `winspool.drv`. Loaded only on Windows. */
export async function loadWinspool(): Promise<Spooler> {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Only 64-bit Windows has this service');
  const { default: koffi } = await import('koffi');
  const library = koffi.load('winspool.drv');
  koffi.struct('DOC_INFO_1W', { pDocName: 'str16', pOutputFile: 'str16', pDatatype: 'str16' });
  const find = (declaration: string): Call => {
    const native = library.func(declaration) as unknown as { async: (...values: unknown[]) => void };
    return promisify((...values: unknown[]) => native.async(...values));
  };
  const openPrinter = find('int __stdcall OpenPrinterW(str16 name, _Out_ void **printer, void *defaults)');
  const closePrinter = find('int __stdcall ClosePrinter(void *printer)');
  const getPrinter = find(
    'int __stdcall GetPrinterW(void *printer, uint32_t level, _Out_ uint8_t *info, uint32_t size, _Out_ uint32_t *used)',
  );
  const startDocument = find('uint32_t __stdcall StartDocPrinterW(void *printer, uint32_t level, DOC_INFO_1W *info)');
  const startPage = find('int __stdcall StartPagePrinter(void *printer)');
  const writePrinter = find(
    'int __stdcall WritePrinter(void *printer, const uint8_t *bytes, uint32_t size, _Out_ uint32_t *written)',
  );
  const endPage = find('int __stdcall EndPagePrinter(void *printer)');
  const endDocument = find('int __stdcall EndDocPrinter(void *printer)');
  const getJob = find(
    'int __stdcall GetJobW(void *printer, uint32_t job, uint32_t level, _Out_ uint8_t *info, uint32_t size, _Out_ uint32_t *used)',
  );
  const setJob = find(
    'int __stdcall SetJobW(void *printer, uint32_t job, uint32_t level, void *info, uint32_t command)',
  );

  return {
    open: async (name) => {
      const found: [bigint | null] = [null];
      return (await openPrinter(name, found, null)) ? found[0] : null;
    },
    readPrinter: async (printer) => {
      const info = Buffer.alloc(infoBytes);
      if (!(await getPrinter(printer, printerInfoLevel, info, info.length, [0]))) return null;
      return { attributes: info.readUInt32LE(attributesAt), status: info.readUInt32LE(printerStatusAt) };
    },
    write: async (printer, bytes) => {
      const document = { pDocName: 'Ruby Licious POS', pOutputFile: null, pDatatype: 'RAW' };
      const jobId = Number(await startDocument(printer, 1, document));
      if (jobId === 0) return { jobId, isWhole: false };
      const written: [number] = [0];
      const isOpen = Boolean(await startPage(printer));
      const isTaken = isOpen && Boolean(await writePrinter(printer, bytes, bytes.length, written));
      await endPage(printer);
      const isEnded = Boolean(await endDocument(printer));
      return { jobId, isWhole: isTaken && isEnded && written[0] === bytes.length };
    },
    readJob: async (printer, jobId) => {
      const info = Buffer.alloc(infoBytes);
      return (await getJob(printer, jobId, 1, info, info.length, [0])) ? info.readUInt32LE(jobStatusAt) : null;
    },
    removeJob: async (printer, jobId) => {
      await setJob(printer, jobId, 0, null, deleteJob);
    },
    close: async (printer) => {
      await closePrinter(printer);
    },
  };
}
