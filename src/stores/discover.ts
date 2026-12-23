import { defineStore } from 'pinia';
import { computed, reactive, ref, toRefs } from 'vue';
import type {
  DiscoverFilters,
  DiscoverFiltersRequest,
  DiscoverRequest,
  MediaItem,
} from '@shared/api';
import { getApi } from '@/services/api';
import { safeCall } from '@/stores/account';
import {
  addNextPage,
  emptyList,
  hasMorePages,
  showAnswer,
  startLoading,
} from '@/util/pagedList';

/** A discovery without its page: the filters, the language and the country. */
export type Discovery = Omit<DiscoverRequest, 'page'>;

const keyOf = (request: Discovery | DiscoverFiltersRequest) =>
  JSON.stringify(request);

/**
 * The titles of the Explore page, page after page, and what its filters
 * offer. The pages stay while the filters do, so coming back from a title
 * finds them where the user left.
 */
export const useDiscoverStore = defineStore('discover', () => {
  const list = reactive(emptyList<MediaItem>());
  const { page: currentPage, ...shown } = toRefs(list);
  const hasMore = computed(() => hasMorePages(list));
  /** The discovery the results are of, once TMDB answered it. */
  const answered = ref<string | null>(null);

  let current: Discovery | null = null;
  let currentKey = '';
  // Ignores answers of an older discovery.
  let latestRequest = 0;

  const ask = (request: Discovery, page: number) =>
    safeCall(() => getApi().tmdb.discover({ ...request, page }));

  /**
   * The first page of a discovery. The same one again keeps the pages
   * already there, or the one on its way.
   */
  async function discover(request: Discovery) {
    const key = keyOf(request);

    if (key === currentKey && (list.loading || answered.value === key)) {
      return;
    }

    const id = ++latestRequest;

    current = request;
    currentKey = key;
    startLoading(list);

    const answer = await ask(request, 1);

    if (id !== latestRequest) {
      return;
    }

    answered.value = answer.ok ? key : null;
    showAnswer(list, answer);
  }

  /** Asks for the same discovery again, after a failure. */
  function retry() {
    if (current) {
      currentKey = '';
      void discover(current);
    }
  }

  /** The page after the last one shown, at the end of the results. */
  async function loadMore() {
    const discovery = current;

    if (!discovery) {
      return;
    }

    const id = latestRequest;

    await addNextPage(
      list,
      (page) => ask(discovery, page),
      () => id === latestRequest,
    );
  }

  // What the filters offer, by type, language and country.
  const filters = ref<Record<string, DiscoverFilters>>({});
  const filtersFailed = ref<string[]>([]);
  const pendingFilters = new Map<string, Promise<void>>();

  /**
   * Loads what the filters of a type offer, once. A failure lets the next
   * call try again.
   */
  function loadFilters(request: DiscoverFiltersRequest): Promise<void> {
    const key = keyOf(request);

    if (filters.value[key]) {
      return Promise.resolve();
    }

    let pending = pendingFilters.get(key);

    if (!pending) {
      filtersFailed.value = filtersFailed.value.filter((one) => one !== key);
      pending = safeCall(() => getApi().tmdb.discoverFilters(request))
        .then((answer) => {
          if (answer.ok) {
            filters.value = { ...filters.value, [key]: answer.data };
          } else {
            filtersFailed.value = [...filtersFailed.value, key];
          }
        })
        .finally(() => pendingFilters.delete(key));
      pendingFilters.set(key, pending);
    }

    return pending;
  }

  const filtersOf = (request: DiscoverFiltersRequest) =>
    filters.value[keyOf(request)] ?? null;

  const filtersFailedFor = (request: DiscoverFiltersRequest) =>
    filtersFailed.value.includes(keyOf(request));

  return {
    ...shown,
    currentPage,
    hasMore,
    discover,
    retry,
    loadMore,
    loadFilters,
    filtersOf,
    filtersFailedFor,
  };
});
