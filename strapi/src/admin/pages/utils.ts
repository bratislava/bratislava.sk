/**
 * Helpers shared by the custom admin pages in this folder
 */

export type Locale = { code: string; name: string }

export const selectStyle = {
  width: '100%',
  padding: '8px 12px',
  border: '1px solid #dcdce4',
  borderRadius: '4px',
  fontSize: '14px',
  backgroundColor: 'white',
}

export const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Neznáma chyba'

/**
 * Quotes a value if it contains the delimiter, a quote or a newline (works for both CSV and TSV)
 */
const escapeCell = (value: string, delimiter: string) =>
  value.includes(delimiter) || /["\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value

export const toDelimited = (rows: string[][], delimiter: string) =>
  rows.map((row) => row.map((cell) => escapeCell(cell, delimiter)).join(delimiter)).join('\r\n')

export const downloadCsv = (rows: string[][], fileName: string) => {
  // BOM so that Excel reads the file as UTF-8 (diacritics)
  const blob = new Blob(['﻿', toDelimited(rows, ',')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

/**
 * Absolute URL of the admin, e.g. "https://bratislava-strapi.bratislava.sk/admin", pass it the result of react-router's useHref('/')
 */
export const getAdminBaseUrl = (adminBasePath: string) =>
  `${window.location.origin}${adminBasePath.replace(/\/$/, '')}`
