import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

// Spreadsheet-safe CSV: text that starts like a formula is prefixed so it opens as text.
function cell(v) {
  if (v == null) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCSV = (header, rows) => [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');

/** Writes the file to the app cache and opens the system share sheet (Files, Drive, Mail…). */
export async function shareCSV(filename, text) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this device.');
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  // The byte-order mark makes Excel open the file as UTF-8.
  await file.write(`\uFEFF${text}`, { encoding: 'utf8' });
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: filename, UTI: 'public.comma-separated-values-text' });
}

export const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
