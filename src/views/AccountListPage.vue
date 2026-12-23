<script setup lang="ts">
  import { computed, watch } from 'vue';
  import type { TitleList } from '@shared/api';
  import AppButton from '@/components/ui/AppButton.vue';
  import AppLoadingBar from '@/components/ui/AppLoadingBar.vue';
  import AppLoadMore from '@/components/ui/AppLoadMore.vue';
  import AppSegmented from '@/components/ui/AppSegmented.vue';
  import AppState from '@/components/ui/AppState.vue';
  import CardGrid from '@/components/Cards/CardGrid.vue';
  import CardGridSkeleton from '@/components/Cards/CardGridSkeleton.vue';
  import CardViewPicker from '@/components/Cards/CardViewPicker.vue';
  import { useAccountListsStore } from '@/stores/accountLists';
  import { useAccountPage } from '@/util/accountPage';
  import { MEDIA_TYPES } from '@/util/constants';
  import { hasMorePages } from '@/util/pagedList';

  const props = defineProps<{ list: TitleList }>();

  const { t, locale } = useI18n();
  const lists = useAccountListsStore();

  const view = computed(() => lists.views[props.list]);
  const TEXTS: Record<
    TitleList,
    { heading: string; empty: string; icon: string }
  > = {
    watchlist: {
      heading: 'lists.watchlist',
      empty: 'lists.emptyWatchlist',
      icon: 'pi pi-bookmark',
    },
    favorite: {
      heading: 'lists.favorites',
      empty: 'lists.emptyFavorites',
      icon: 'pi pi-heart',
    },
    rated: {
      heading: 'lists.rated',
      empty: 'lists.emptyRated',
      icon: 'pi pi-star',
    },
  };
  const texts = computed(() => TEXTS[props.list]);

  const TYPES = [
    { value: MEDIA_TYPES.MOVIE, label: 'lists.movies' },
    { value: MEDIA_TYPES.TV_SHOW, label: 'lists.tvShows' },
  ] as const;

  const kinds = computed(() =>
    TYPES.map((type) => ({ value: type.value, label: t(type.label) })),
  );
  // Movies or tv shows: another kind starts again from its first page.
  const kind = computed({
    get: () => view.value.type,
    set: (value: string) =>
      void lists.load(props.list, value as (typeof TYPES)[number]['value']),
  });

  // Asked again on every visit: the lists change on the page of a title,
  // and on the TMDB website. What was shown stays until the answer comes.
  watch([() => props.list, locale], () => lists.load(props.list), {
    immediate: true,
  });

  useAccountPage(() => view.value.results);
</script>

<template>
  <div class="pb-6">
    <div class="my-5 text-center">
      <h1 class="mb-3 text-2xl">{{ t(texts.heading) }}</h1>
    </div>

    <div class="mb-2 flex justify-center">
      <AppSegmented
        v-model="kind"
        :options="kinds"
        :label="t('lists.kind')"
        :name="`${list}-type`"
      />
    </div>

    <AppState
      v-if="view.error && view.error.code !== 'signed-out'"
      tone="error"
      icon="pi pi-exclamation-triangle"
    >
      {{ t('lists.error') }}
      <template #actions>
        <AppButton
          :label="t('lists.tryAgain')"
          icon="pi pi-refresh"
          @click="lists.load(list)"
        />
      </template>
    </AppState>

    <div v-else-if="view.results.length" :aria-busy="view.loading">
      <!-- Asked again, in another language: the list stays readable. -->
      <AppLoadingBar v-if="view.loading" class="my-1" />

      <div class="page flex justify-end pt-2">
        <CardViewPicker :name="`${list}-view`" />
      </div>

      <CardGrid :items="view.results" />

      <AppLoadMore
        :loading="view.loadingMore"
        :failed="view.moreFailed"
        :has-more="hasMorePages(view)"
        @more="lists.loadMore(list)"
      />
    </div>

    <AppState v-else-if="view.loaded && !view.loading" :icon="texts.icon">
      {{ t(texts.empty) }}
    </AppState>

    <!-- The shape of the list until it comes; the text is for screen
         readers. -->
    <CardGridSkeleton v-else :label="t('lists.loading')" />
  </div>
</template>
