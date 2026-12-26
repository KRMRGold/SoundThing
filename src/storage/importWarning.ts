export const largeFileBytes = 50 * 1024 * 1024;
export const largeBatchBytes = 150 * 1024 * 1024;

export function largeImportWarning(files: readonly { name: string; size: number }[]): string | undefined {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const largest = files.reduce((best, file) => file.size > (best?.size ?? 0) ? file : best, files[0]);
  if (!largest || (largest.size < largeFileBytes && total < largeBatchBytes)) return undefined;
  const mb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;
  return files.length === 1
    ? `Large file: ${largest.name} is ${mb(largest.size)} — decoding and browser storage may take a while. Continuing…`
    : `Large import: ${files.length} files, ${mb(total)} total (largest ${largest.name}, ${mb(largest.size)}) — decoding and browser storage may take a while. Continuing…`;
}
