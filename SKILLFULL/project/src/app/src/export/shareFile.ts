/**
 * Hands an export file to the user: native share sheet (save to Files, mail, …) via
 * expo-file-system + expo-sharing; on web a browser download via Blob + object URL.
 */
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { ExportFile } from './exportData';

export type ShareOutcome = 'shared' | 'downloaded' | 'unavailable';

function downloadOnWeb(file: ExportFile): ShareOutcome {
  const g = globalThis as unknown as {
    document?: { createElement(tag: string): { href: string; download: string; click(): void; remove?(): void }; body?: { appendChild(n: unknown): void } };
    URL?: { createObjectURL(b: unknown): string; revokeObjectURL(u: string): void };
    Blob?: new (parts: unknown[], opts: { type: string }) => unknown;
  };
  if (!g.document || !g.URL || !g.Blob) return 'unavailable';
  const url = g.URL.createObjectURL(new g.Blob([file.content], { type: `${file.mimeType};charset=utf-8` }));
  const a = g.document.createElement('a');
  a.href = url;
  a.download = file.filename;
  g.document.body?.appendChild(a);
  a.click();
  a.remove?.();
  setTimeout(() => g.URL!.revokeObjectURL(url), 1000);
  return 'downloaded';
}

export async function shareExportFile(file: ExportFile): Promise<ShareOutcome> {
  if (Platform.OS === 'web') return downloadOnWeb(file);
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  const target = new File(Paths.cache, file.filename);
  target.create({ overwrite: true });
  await target.write(file.content);
  await Sharing.shareAsync(target.uri, { mimeType: file.mimeType, dialogTitle: file.filename });
  return 'shared';
}
