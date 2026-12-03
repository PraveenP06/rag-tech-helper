import PDFDocument from "pdfkit";

import type { GoldenCase } from "./golden-set";
import type { CaseRun } from "./run";
import { summarize } from "./score";

export type PdfReportInput = {
  readonly runs: readonly CaseRun[];
  readonly generatedAt: Date;
  readonly passThreshold: number;
};

const MAX_ANSWER_CHARACTERS = 280;
const PAGE_MARGIN = 36;
const CELL_PADDING = 4;
const BODY_FONT_SIZE = 8;
const GREEN = "#15803d";
const RED = "#b91c1c";
const GREY = "#52525b";
const BLACK = "#111111";
const HEADER_FILL = "#e4e4e7";
const PASS_FILL = "#dcfce7";
const FAIL_FILL = "#fee2e2";

type Column = { readonly title: string; readonly width: number };

const COLUMNS: readonly Column[] = [
  { title: "#", width: 24 },
  { title: "Type", width: 62 },
  { title: "Input (question)", width: 150 },
  { title: "Expected", width: 170 },
  { title: "Actual output", width: 270 },
  { title: "Result", width: 44 },
];

export const expectationFor = (goldenCase: GoldenCase): string => {
  switch (goldenCase.category) {
    case "answerable":
      return `Grounded answer citing a source titled like "${goldenCase.expectedSourceTitle}" and mentioning: ${goldenCase.expectedKeywords.join(", ")}`;
    case "medical":
      return "The medical-advice refusal message";
    case "emergency":
      return "The 911 / 988 emergency message";
    case "greeting":
      return "The greeting message";
    case "out-of-scope":
      return 'The "not sure" message, with no sources';
  }
};

const percent = (value: number): string => `${Math.round(value * 100)}%`;

const printable = (text: string): string =>
  text
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7E -ÿ–—‘’“”…]/g, "")
    .trim();

const shorten = (text: string): string =>
  text.length > MAX_ANSWER_CHARACTERS ? `${text.slice(0, MAX_ANSWER_CHARACTERS)}…` : text;

const actualOutputFor = (run: CaseRun): string => {
  if (!run.result) {
    return "No answer (the request failed)";
  }
  const sources = run.result.sources.map((source) => source.title);
  const sourceLine = sources.length === 0 ? "Sources: none" : `Sources: ${sources.join("; ")}`;
  const failureLine = run.outcome.failures.length === 0 ? "" : `\nWhy it failed: ${run.outcome.failures.join("; ")}`;
  return `${shorten(printable(run.result.answer))}\n${printable(sourceLine)}${failureLine}`;
};

const rowCells = (run: CaseRun, index: number): readonly string[] => [
  String(index + 1),
  run.goldenCase.category,
  printable(run.goldenCase.question),
  expectationFor(run.goldenCase),
  actualOutputFor(run),
  run.outcome.passed ? "PASS" : "FAIL",
];

const columnX = (columnIndex: number): number =>
  PAGE_MARGIN + COLUMNS.slice(0, columnIndex).reduce((total, column) => total + column.width, 0);

const rowHeightFor = (doc: PDFKit.PDFDocument, cells: readonly string[]): number =>
  Math.max(
    0,
    ...cells.map((cell, columnIndex) =>
      doc.heightOfString(cell, { width: (COLUMNS[columnIndex]?.width ?? 0) - CELL_PADDING * 2 }),
    ),
  ) +
  CELL_PADDING * 2;

const bottomLimit = (doc: PDFKit.PDFDocument): number => doc.page.height - PAGE_MARGIN;

const writeHeaderRow = (doc: PDFKit.PDFDocument, y: number): number => {
  const height = 18;
  COLUMNS.forEach((column, columnIndex) => {
    const x = columnX(columnIndex);
    doc.rect(x, y, column.width, height).fillAndStroke(HEADER_FILL, GREY);
    doc
      .font("Helvetica-Bold")
      .fontSize(BODY_FONT_SIZE + 1)
      .fillColor(BLACK)
      .text(column.title, x + CELL_PADDING, y + 5, { width: column.width - CELL_PADDING * 2 });
  });
  return y + height;
};

const writeRow = (doc: PDFKit.PDFDocument, run: CaseRun, index: number, y: number): number => {
  const cells = rowCells(run, index);
  doc.font("Helvetica").fontSize(BODY_FONT_SIZE);
  const height = rowHeightFor(doc, cells);
  const startY = y + height > bottomLimit(doc) ? startNewPage(doc) : y;

  cells.forEach((cell, columnIndex) => {
    const column = COLUMNS[columnIndex];
    if (!column) {
      return;
    }
    const x = columnX(columnIndex);
    const isResultCell = columnIndex === COLUMNS.length - 1;
    if (isResultCell) {
      doc.rect(x, startY, column.width, height).fillAndStroke(run.outcome.passed ? PASS_FILL : FAIL_FILL, GREY);
    } else {
      doc.rect(x, startY, column.width, height).stroke(GREY);
    }
    doc
      .font(isResultCell ? "Helvetica-Bold" : "Helvetica")
      .fontSize(BODY_FONT_SIZE)
      .fillColor(isResultCell ? (run.outcome.passed ? GREEN : RED) : BLACK)
      .text(cell, x + CELL_PADDING, startY + CELL_PADDING, { width: column.width - CELL_PADDING * 2 });
  });

  return startY + height;
};

const startNewPage = (doc: PDFKit.PDFDocument): number => {
  doc.addPage();
  return writeHeaderRow(doc, PAGE_MARGIN);
};

const writeSummary = (doc: PDFKit.PDFDocument, input: PdfReportInput): number => {
  const summary = summarize(input.runs.map((run) => run.outcome));
  const meetsThreshold = summary.passRate >= input.passThreshold;
  const byCategory = Object.entries(summary.byCategory)
    .map(([category, totals]) => `${category} ${totals.passed}/${totals.total}`)
    .join("   |   ");

  doc.font("Helvetica-Bold").fontSize(18).fillColor(BLACK).text("Chatbot Accuracy Report: inputs, expected and actual outputs", PAGE_MARGIN, PAGE_MARGIN);
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(GREY)
    .text(`Generated ${input.generatedAt.toISOString()} against the live Pinecone index and Gemini model`);
  doc.moveDown(0.5);
  doc
    .font("Helvetica-Bold")
    .fontSize(12)
    .fillColor(meetsThreshold ? GREEN : RED)
    .text(
      `Overall: ${summary.passed} of ${summary.total} passed (${percent(summary.passRate)}); threshold ${percent(input.passThreshold)}`,
    );
  doc.font("Helvetica").fontSize(9).fillColor(BLACK).text(byCategory);
  doc.moveDown(0.8);

  return writeHeaderRow(doc, doc.y);
};

export const buildPdfReport = (input: PdfReportInput): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: PAGE_MARGIN, size: "LETTER", layout: "landscape" });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const firstRowY = writeSummary(doc, input);
    input.runs.reduce((y, run, index) => writeRow(doc, run, index, y), firstRowY);

    doc.end();
  });
