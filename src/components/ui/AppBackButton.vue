<script setup lang="ts">
  import { useRouter, type RouteLocationRaw } from 'vue-router';
  import AppButton from '@/components/ui/AppButton.vue';

  const props = defineProps<{
    /** For a page opened by its address, with nowhere to go back to. */
    fallback: RouteLocationRaw;
    label?: string;
  }>();

  const { t } = useI18n();
  const router = useRouter();

  function back() {
    if (router.options.history.state.back) {
      router.back();
    } else {
      void router.push(props.fallback);
    }
  }
</script>

<template>
  <!-- Back to where the user came from. -->
  <AppButton
    :label="label ?? t('details.back')"
    icon="pi pi-arrow-left"
    severity="ghost"
    class="-ml-3"
    @click="back"
  />
</template>
