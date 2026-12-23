import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { MediaItem } from '@shared/api';
import { formatDay } from '@/util/day';
import { mediaTitle, mediaType, mediaYear } from '@/util/media';
import { creditRole } from '@/util/people';

/** What a card says of a title, on a poster or as a line of a list. */
export function useMediaCard(item: () => MediaItem) {
  const { t, locale } = useI18n();

  const title = computed(() => mediaTitle(item()));
  const year = computed(() => mediaYear(item()));
  const rating = computed(() => {
    const average = item().vote_average;

    return average ? average.toFixed(1) : null;
  });
  const typeLabel = computed(() =>
    mediaType(item()) === 'tv' ? 'pageTitles.tvShow' : 'pageTitles.movie',
  );

  // Only the titles of the page of a person have one: who they played, or
  // what they did.
  const role = computed(() => creditRole(item(), t));

  // Only the titles of the list of rated titles have one.
  const yourRating = computed(() => {
    const { rating: given } = item();

    return typeof given === 'number'
      ? new Intl.NumberFormat(locale.value, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(given)
      : null;
  });

  // Only the titles of the list of watched titles have one.
  const watchedOn = computed(() => {
    const { watchedAt } = item();

    return watchedAt ? formatDay(watchedAt, locale.value, 'medium') : null;
  });

  return { title, year, rating, typeLabel, role, yourRating, watchedOn };
}
