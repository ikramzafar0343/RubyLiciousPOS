export { cleanText, isPlain } from './printText.ts';
export type { LetterSize, Paper, PaperColumns, PaperPart } from './paper.ts';
export { dotsPerLetter, drawingKey, textsToDraw, widthInDots, type Picture, type TextToDraw } from './pictures.ts';
export { encodeDrawer, encodePaper, noPictures, type PaperPictures } from './encodePaper.ts';
export {
  askIfFinished,
  askStatus,
  isFinishedAnswer,
  isStatusAnswer,
  readFault,
  statusQuestions,
  type PrinterFault,
  type StatusQuestion,
} from './printerStatus.ts';
export {
  receiptPaper,
  type ReceiptHeading,
  type ReceiptInput,
  type ReceiptOrder,
  type ReceiptPayment,
} from './receipt.ts';
export {
  changedTicketLines,
  firstTicketLines,
  kitchenPaper,
  type TicketInput,
  type TicketLine,
} from './kitchenTicket.ts';
export { shiftPaper, testPaper, type ShiftReport } from './otherPapers.ts';
