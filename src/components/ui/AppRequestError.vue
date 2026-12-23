<script setup lang="ts">
  import { computed } from 'vue';
  import type { TmdbFailure } from '@shared/api';
  import AppButton from '@/components/ui/AppButton.vue';
  import AppState from '@/components/ui/AppState.vue';
  import { useAccessProblem } from '@/util/access';

  const props = withDefaults(
    defineProps<{
      error: TmdbFailure;
      /** The message of a failure that asking again may solve. */
      failed: string;
      /** The message of a site without access to TMDB. */
      unavailable?: string;
      /** The message of a page whose address is of nothing. */
      notFound?: string;
    }>(),
    { unavailable: 'details.errorWebUnavailable', notFound: undefined },
  );

  defineEmits<{ retry: [] }>();

  const { t } = useI18n();

  // A failure of the credential and not of the request.
  const problem = useAccessProblem(() => props.error);
  const missing = computed(() =>
    props.error.code === 'not-found' ? props.notFound : undefined,
  );

  const message = computed(() => {
    if (!problem.value) {
      return missing.value ?? props.failed;
    }

    return problem.value === 'webUnavailable'
      ? props.unavailable
      : `access.${problem.value}`;
  });
</script>

<template>
  <!-- What a page says when TMDB did not answer it, with what to do: open
       the settings, or ask again. The slot is for when neither helps. -->
  <AppState
    tone="error"
    :icon="missing ? 'pi pi-question-circle' : 'pi pi-exclamation-triangle'"
  >
    {{ t(message) }}
    <template #actions>
      <RouterLink
        v-if="problem && problem !== 'webUnavailable'"
        :to="{ name: 'settings' }"
      >
        {{ t('access.openSettings') }}
      </RouterLink>
      <AppButton
        v-else-if="!problem && !missing"
        :label="t('details.tryAgain')"
        icon="pi pi-refresh"
        @click="$emit('retry')"
      />
      <slot v-else />
    </template>
  </AppState>
</template>
