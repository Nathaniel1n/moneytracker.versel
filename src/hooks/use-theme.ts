import { useAppTheme } from '@/theme';

/**
 * Convenience hook returning the active MoneyTrack color palette.
 */
export function useTheme() {
  return useAppTheme().colors;
}
