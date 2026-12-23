import { watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import type { MediaItem } from '@shared/api';
import { useGenresStore } from '@/stores/genres';
import { useSessionStore } from '@/stores/session';

/** What the pages with titles of the account share, given those titles. */
export function useAccountPage(results: () => MediaItem[]) {
  const { locale } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const genres = useGenresStore();
  const session = useSessionStore();

  watch([locale, results], () => genres.load(locale.value), {
    immediate: true,
  });

  // Signed out here, in this window or because TMDB ended the session: to
  // the sign in, which comes back here.
  watch(
    () => session.account,
    (account) => {
      if (!account) {
        router.replace({ name: 'account', query: { next: route.fullPath } });
      }
    },
  );
}
