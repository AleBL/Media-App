import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { MediaDetails, MediaType } from '@shared/api';
import i18n from '@/plugins/i18n';
import { getApi } from '@/services/api';
import { useSettingsStore } from '@/stores/settings';
import { usePageData } from '@/util/pageData';

/** The page of the movie or tv show being shown. */
export const useDetailsStore = defineStore('details', () => {
  const {
    data: details,
    loading,
    error,
    load: ask,
  } = usePageData<MediaDetails>();
  /** The country that where to watch is about. */
  const region = ref('');

  function load(type: MediaType, id: number) {
    const language = i18n.global.locale.value;

    // Chosen on the settings page, or the one of the system.
    region.value = useSettingsStore().regionFor(language);

    return ask(
      (shown) => shown.type === type && shown.id === id,
      () => getApi().tmdb.details({ type, id, language, region: region.value }),
    );
  }

  return { details, region, loading, error, load };
});
