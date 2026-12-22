import { MAX_LEVEL } from '../desk/desk-types';

/**
 * A level as a person types it (the review's V10): 0 to 255, or a per cent of full with "%" ("50%" is 128, "100 %"
 * 255; a comma for the decimal point). Null for text that is no level, or one past 255 or 100 %.
 */
export function levelFrom(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  const percent = /^(\d+(?:\.\d*)?|\.\d+)\s*%$/.exec(trimmed);
  if (percent) {
    const share = Number(percent[1]);
    return share <= 100 ? Math.round((share * MAX_LEVEL) / 100) : null;
  }
  if (!/^\d+$/.test(trimmed)) return null;
  const level = Number(trimmed);
  return level <= MAX_LEVEL ? level : null;
}
