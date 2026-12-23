import { ref, shallowRef } from 'vue';
import type { Result, TmdbFailure } from '@shared/api';
import { safeCall } from '@/stores/account';

/** What a page is about, for its store: a title, a season or a person. */
export function usePageData<T>() {
  const data = shallowRef<T | null>(null);
  const loading = ref(false);
  const error = ref<TmdbFailure | null>(null);

  // Ignores answers of an older request.
  let latestRequest = 0;

  /**
   * What is on the screen goes away at once, unless it `isSame`: that one
   * stays while it is asked for again, in another language.
   */
  async function load(
    isSame: (shown: T) => boolean,
    ask: () => Promise<Result<T>>,
  ) {
    const request = ++latestRequest;

    error.value = null;
    loading.value = true;

    if (data.value && !isSame(data.value)) {
      data.value = null;
    }

    const answer = await safeCall(ask);

    if (request !== latestRequest) {
      return;
    }

    if (answer.ok) {
      data.value = answer.data;
    } else {
      data.value = null;
      error.value = answer.error;
    }

    loading.value = false;
  }

  return { data, loading, error, load };
}
