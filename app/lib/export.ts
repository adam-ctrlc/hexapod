import { nextTick, shallowRef } from 'vue'

type CellValue = string | number

export interface ExportColumn<Row> {
  readonly header: string
  readonly value: (row: Row) => CellValue
  /** Column width in characters, for Excel. */
  readonly width: number
  /** Excel number format, such as `0.0`. */
  readonly format?: string
}

export interface ExportSheet {
  readonly title: string
  /** File name without its extension. */
  readonly filename: string
  readonly headers: readonly string[]
  readonly widths: Uint16Array
  readonly formats: readonly (string | undefined)[]
  readonly rows: readonly (readonly CellValue[])[]
}

export const EXPORT_FORMATS = ['csv', 'xlsx', 'pdf', 'txt'] as const

export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** The sheet being printed. `PrintSheet.vue` shows it on paper only. */
export const printedSheet = shallowRef<ExportSheet | null>(null)

/** Reads the rows once, so every format holds the same moment. */
export function createSheet<Row>(
  title: string,
  name: string,
  columns: readonly ExportColumn<Row>[],
  rows: readonly Row[],
): ExportSheet {
  // Swedish dates are written as 2026-12-30, in the user's own time zone.
  const date = new Intl.DateTimeFormat('sv-SE').format(new Date())

  return {
    title,
    filename: `${name}-${date}`,
    headers: columns.map((column) => column.header),
    widths: Uint16Array.from(columns, (column) => column.width),
    formats: columns.map((column) => column.format),
    rows: rows.map((row) => columns.map((column) => column.value(row))),
  }
}

function csvCell(value: CellValue): string {
  if (typeof value === 'number') {
    return String(value)
  }

  // A leading quote stops a spreadsheet from running text as a formula.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value

  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function toCsv(sheet: ExportSheet): string {
  const lines = [sheet.headers, ...sheet.rows].map((row) => row.map(csvCell).join(','))

  // Excel needs the byte order mark to read the file as UTF-8.
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export function toText(sheet: ExportSheet): string {
  const lines = [sheet.headers, ...sheet.rows]
  const widths = Uint16Array.from(sheet.headers, (_, column) =>
    Math.max(...lines.map((line) => String(line[column] ?? '').length)),
  )
  const isNumber = sheet.headers.map((_, column) => typeof sheet.rows[0]?.[column] === 'number')

  const format = (line: readonly CellValue[]): string =>
    line
      .map((cell, column) => {
        const width = widths[column] ?? 0
        return isNumber[column] ? String(cell).padStart(width) : String(cell).padEnd(width)
      })
      .join('  ')
      .trimEnd()

  return `${sheet.title}\n\n${lines.map(format).join('\n')}\n`
}

async function toExcel(sheet: ExportSheet): Promise<Blob> {
  const { default: writeExcelFile } = await import('write-excel-file/browser')

  const header = sheet.headers.map((value) => ({ value, fontWeight: 'bold' as const }))
  const rows = sheet.rows.map((row) =>
    row.map((value, column) => {
      const format = sheet.formats[column]
      return typeof value === 'number' && format ? { value, format } : { value }
    }),
  )

  return writeExcelFile([header, ...rows], {
    sheet: sheet.title,
    columns: Array.from(sheet.widths, (width) => ({ width })),
    stickyRowsCount: 1,
  }).toBlob()
}

function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  // The download has to start before its address goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Opens the print window, where every browser can save a PDF. The title names the file. */
async function printPdf(sheet: ExportSheet): Promise<void> {
  const pageTitle = document.title
  printedSheet.value = sheet
  document.title = sheet.filename
  await nextTick()

  try {
    window.print()
  } finally {
    document.title = pageTitle
    printedSheet.value = null
  }
}

export async function exportSheet(sheet: ExportSheet, format: ExportFormat): Promise<void> {
  switch (format) {
    case 'csv':
      saveFile(
        new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }),
        `${sheet.filename}.csv`,
      )
      return
    case 'txt':
      saveFile(
        new Blob([toText(sheet)], { type: 'text/plain;charset=utf-8' }),
        `${sheet.filename}.txt`,
      )
      return
    case 'xlsx':
      saveFile(await toExcel(sheet), `${sheet.filename}.xlsx`)
      return
    case 'pdf':
      await printPdf(sheet)
  }
}
