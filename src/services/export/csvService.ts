import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export interface CsvExportResult {
  ok: boolean;
  message?: string;
  error?: string;
}

/**
 * Writes a CSV file and opens the native share sheet (Android/iOS) or triggers a
 * browser download (Web).
 */
export async function exportCsvFile(
  filename: string,
  csvContent: string,
  dialogTitle: string,
): Promise<CsvExportResult> {
  const safeFilename = filename.endsWith('.csv') ? filename : `${filename}.csv`;

  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return { ok: false, error: 'File download is unavailable in this environment.' };
    }
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return { ok: true, message: `Downloaded ${safeFilename}` };
  }

  try {
    const file = new File(Paths.cache, safeFilename);
    file.create({ overwrite: true });
    await file.write(csvContent);

    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      return {
        ok: false,
        error: 'Sharing is not available on this device.',
      };
    }

    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle,
      UTI: 'public.comma-separated-values-text',
    });

    return { ok: true, message: `Exported ${safeFilename}` };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to export CSV file.';
    return { ok: false, error: message };
  }
}
