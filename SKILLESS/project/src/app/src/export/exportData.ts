/**
 * Data export (FR-34, NFR-24). Works without an account: the CSV files are built on the device from
 * the local store with core `exportAllCsv`, weights in the user's unit.
 */
import { Platform, Share } from 'react-native';
import { exportAllCsv, type DataExport } from '@workout/core';
import { selectSettings, type AppState } from '@/store';

export function buildLocalCsvExport(state: AppState, now?: Date): DataExport {
  const settings = selectSettings(state);
  return exportAllCsv(
    {
      sessions: Object.values(state.data.sessions),
      bodyweight: Object.values(state.data.bodyweight),
      // incl. deleted custom exercises / templates, so old workouts keep their names (TR-10)
      exercises: Object.values(state.data.exercises),
      templates: Object.values(state.data.templates),
    },
    { unit: settings.units, utcOffsetMinutes: -(now ?? new Date()).getTimezoneOffset() },
    now ? { now } : undefined,
  );
}

export interface ShareableFile {
  filename: string;
  mimeType: string;
  content: string;
}

export type FileSharer = (file: ShareableFile) => Promise<void>;

/**
 * Default sharer. Web: browser download via a Blob. Native: the system share sheet with the file's
 * text (save to Files, mail, …).
 */
export const shareFile: FileSharer = async (file) => {
  if (Platform.OS === 'web') {
    const g = globalThis as { document?: Document; URL?: typeof URL; Blob?: typeof Blob };
    if (!g.document || !g.URL || !g.Blob) return;
    const url = g.URL.createObjectURL(new g.Blob([file.content], { type: `${file.mimeType};charset=utf-8` }));
    const a = g.document.createElement('a');
    a.href = url;
    a.download = file.filename;
    a.click();
    setTimeout(() => g.URL?.revokeObjectURL(url), 1000);
    return;
  }
  await Share.share({ title: file.filename, message: file.content });
};

