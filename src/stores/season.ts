import { defineStore } from 'pinia';
import type { SeasonDetails } from '@shared/api';
import i18n from '@/plugins/i18n';
import { getApi } from '@/services/api';
import { usePageData } from '@/util/pageData';

/** The season being shown, with its episodes. */
export const useSeasonStore = defineStore('season', () => {
  const {
    data: season,
    loading,
    error,
    load: ask,
  } = usePageData<SeasonDetails>();

  const load = (id: number, number: number) =>
    ask(
      (shown) => shown.showId === id && shown.number === number,
      () =>
        getApi().tmdb.season({
          id,
          season: number,
          language: i18n.global.locale.value,
        }),
    );

  return { season, loading, error, load };
});
