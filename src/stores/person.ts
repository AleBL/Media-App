import { defineStore } from 'pinia';
import type { PersonDetails } from '@shared/api';
import i18n from '@/plugins/i18n';
import { getApi } from '@/services/api';
import { usePageData } from '@/util/pageData';

/** The page of the person being shown. */
export const usePersonStore = defineStore('person', () => {
  const {
    data: person,
    loading,
    error,
    load: ask,
  } = usePageData<PersonDetails>();

  const load = (id: number) =>
    ask(
      (shown) => shown.id === id,
      () => getApi().tmdb.person({ id, language: i18n.global.locale.value }),
    );

  return { person, loading, error, load };
});
