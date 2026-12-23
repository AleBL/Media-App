import { defineStore } from 'pinia';
import { computed, reactive, ref, toRefs } from 'vue';
import type { SearchItem, SearchType } from '@shared/api';
import i18n from '@/plugins/i18n';
import { getApi } from '@/services/api';
import { safeCall } from '@/stores/account';
import {
  addNextPage,
  emptyList,
  hasMorePages,
  showAnswer,
  startLoading,
} from '@/util/pagedList';

export const MIN_QUERY_LENGTH = 2;
export const SEARCH_DEBOUNCE_MS = 350;

export const useSearchStore = defineStore('search', () => {
  const query = ref('');
  const mediaType = ref<SearchType>('movie');
  /** Of release, for movies and tv shows; null for any year. */
  const year = ref<number | null>(null);
  // What the results were searched as, which mediaType no longer is while
  // a search of another type is loading.
  const resultsType = ref<SearchType>('movie');

  const list = reactive(emptyList<SearchItem>());
  const {
    page: currentPage,
    // True once the current query has been answered by TMDB.
    loaded: searched,
    ...shown
  } = toRefs(list);
  const hasMore = computed(() => hasMorePages(list));

  // Ignores answers of an older request.
  let latestRequest = 0;

  const ask = (page: number) =>
    safeCall(() =>
      getApi().tmdb.search({
        type: mediaType.value,
        query: query.value.trim(),
        page,
        language: i18n.global.locale.value,
        // People have no year.
        ...(year.value !== null &&
          mediaType.value !== 'multi' && { year: year.value }),
      }),
    );

  /**
   * The page after the last one shown, at the end of the results. A new
   * search meanwhile wins: the answer is dropped.
   */
  async function loadMore() {
    const request = latestRequest;

    await addNextPage(list, ask, () => request === latestRequest);
  }

  async function search(page = 1) {
    const request = ++latestRequest;

    if (query.value.trim().length < MIN_QUERY_LENGTH) {
      Object.assign(list, emptyList());
      return;
    }

    startLoading(list);

    const type = mediaType.value;
    const answer = await ask(page);

    if (request !== latestRequest) {
      return;
    }

    if (answer.ok) {
      resultsType.value = type;
    }

    showAnswer(list, answer);
  }

  return {
    query,
    mediaType,
    year,
    ...shown,
    resultsType,
    currentPage,
    searched,
    hasMore,
    search,
    loadMore,
  };
});
