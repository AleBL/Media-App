import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import type { MediaType, TitleList, TmdbFailure } from '@shared/api';
import i18n from '@/plugins/i18n';
import { getApi } from '@/services/api';
import { safeCall } from '@/stores/account';
import { useSessionStore } from '@/stores/session';
import {
  addNextPage,
  emptyList,
  reloadPages,
  type PagedList,
} from '@/util/pagedList';

/** The movies or the tv shows of a list, the pages shown so far. */
export interface ListView extends PagedList {
  type: MediaType;
}

const emptyView = (): ListView => ({ ...emptyList(), type: 'movie' });

const emptyViews = (): Record<TitleList, ListView> => ({
  watchlist: emptyView(),
  favorite: emptyView(),
  rated: emptyView(),
});

/**
 * Watchlist, favorites and rated titles, more pages added as the user
 * scrolls. What was shown stays while it reloads, and reloading asks for as
 * many pages again, so coming back finds the user where they were.
 */
export const useAccountListsStore = defineStore('accountLists', () => {
  const session = useSessionStore();
  const views = ref(emptyViews());
  // Ignores answers of an older request of each list.
  const latestRequest: Record<TitleList, number> = {
    watchlist: 0,
    favorite: 0,
    rated: 0,
  };

  watch(
    () => session.account?.id,
    () => {
      views.value = emptyViews();
      latestRequest.watchlist += 1;
      latestRequest.favorite += 1;
      latestRequest.rated += 1;
    },
  );

  const ask = (list: TitleList, type: MediaType, page: number) =>
    safeCall(() =>
      getApi().account.list({
        list,
        type,
        page,
        language: i18n.global.locale.value,
      }),
    );

  function handleFailure(failure: TmdbFailure | undefined) {
    if (failure?.code === 'signed-out') {
      void session.load();
    }
  }

  /** The pages shown, asked again; the first one of another type. */
  async function load(
    list: TitleList,
    type = views.value[list].type,
  ): Promise<void> {
    const request = ++latestRequest[list];
    const view = views.value[list];

    if (type !== view.type) {
      Object.assign(view, emptyList(), { type });
    }

    handleFailure(
      await reloadPages(
        view,
        (page) => ask(list, type, page),
        () => request === latestRequest[list],
      ),
    );
  }

  /** The page after the ones shown, at the end. */
  async function loadMore(list: TitleList): Promise<void> {
    const view = views.value[list];
    const request = latestRequest[list];

    handleFailure(
      await addNextPage(
        view,
        (page) => ask(list, view.type, page),
        () => request === latestRequest[list],
      ),
    );
  }

  return { views, load, loadMore };
});
