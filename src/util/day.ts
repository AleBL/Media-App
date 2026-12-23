/**
 * A day as TMDB sends it (YYYY-MM-DD), written the way of the language. Read
 * as UTC on both ends, so no timezone moves it to another day.
 */
export function formatDay(
  day: string,
  locale: string,
  dateStyle: 'long' | 'medium' = 'long',
) {
  const [year, month, date] = day.split('-').map(Number);

  return new Intl.DateTimeFormat(locale, { dateStyle, timeZone: 'UTC' }).format(
    Date.UTC(year, month - 1, date),
  );
}
