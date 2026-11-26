import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export interface CsvFile { name: string; content: string }

/** Web: browser download per file. Native: write to the cache dir and open the share sheet (FR-34). */
export async function saveCsvFiles(files: CsvFile[]): Promise<void> {
  if (Platform.OS === 'web') {
    for (const f of files) {
      const url = URL.createObjectURL(new Blob([f.content], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      a.click();
      URL.revokeObjectURL(url);
    }
    return;
  }
  for (const f of files) {
    const file = new File(Paths.cache, f.name);
    file.create({ overwrite: true });
    await file.write(f.content);
    await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: f.name });
  }
}
