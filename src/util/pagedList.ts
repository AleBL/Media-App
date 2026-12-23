import {
  TMDB_PAGE_SIZE,
  type MediaItem,
  type Paged,
  type Result,
  type SearchItem,
  type TmdbFailure,
} from '@shared/api';
import { searchKey } from '@/util/media';

/** Titles shown one page after the other. */
export interface PagedList<T extends SearchItem = MediaItem> {
  /** The last page shown: they all are, one after the other. */
  page: number;
  results: T[];
  totalResults: number;
  loading: boolean;
  /** TMDB answered at least once. */
  loaded: boolean;
  error: TmdbFailure | null;
  /** The next page, added at the end. */
  loadingMore: boolean;
  moreFailed: boolean;
}

type AskPage<T> = (page: number) => Promise<Result<Paged<T>>>;

export const emptyList = <T extends SearchItem>(): PagedList<T> => ({
  page: 1,
  results: [],
  totalResults: 0,
  loading: false,
  loaded: false,
  error: null,
  loadingMore: false,
  moreFailed: false,
});

export const hasMorePages = (list: { page: number; totalResults: number }) =>
  list.page * TMDB_PAGE_SIZE < list.totalResults;

/** Each title once, as a title can move from one page to the next. */
const unique = <T extends SearchItem>(items: T[]) => [
  ...new Map(items.map((item) => [searchKey(item), item])).values(),
];

/** What is shown stays meanwhile; a next page on its way is not wanted. */
export function startLoading<T extends SearchItem>(list: PagedList<T>) {
  list.loading = true;
  list.error = null;
  list.loadingMore = false;
  list.moreFailed = false;
}

/** The answer to another request, in place of everything shown. */
export function showAnswer<T extends SearchItem>(
  list: PagedList<T>,
  answer: Result<Paged<T>>,
) {
  Object.assign(list, emptyList());

  if (answer.ok) {
    const { page, results, totalResults } = answer.data;

    Object.assign(list, { page, results, totalResults, loaded: true });
  } else {
    list.error = answer.error;
  }
}

/**
 * The pages shown, asked again, so coming back finds them all. Gives the
 * failure, if any; an answer that is no longer the latest is dropped.
 */
export async function reloadPages<T extends SearchItem>(
  list: PagedList<T>,
  ask: AskPage<T>,
  isLatest: () => boolean,
): Promise<TmdbFailure | undefined> {
  startLoading(list);

  const answers = await Promise.all(
    Array.from({ length: Math.max(1, list.page) }, (_, index) =>
      ask(index + 1),
    ),
  );

  if (!isLatest()) {
    return undefined;
  }

  const pages: Paged<T>[] = [];

  for (const answer of answers) {
    if (!answer.ok) {
      list.loading = false;
      list.error = answer.error;

      return answer.error;
    }

    pages.push(answer.data);
  }

  const { totalResults } = pages[0];
  // Titles taken out elsewhere: fewer pages than before.
  const lastPage = Math.max(1, Math.ceil(totalResults / TMDB_PAGE_SIZE));
  const kept = pages.slice(0, lastPage);

  Object.assign(list, {
    page: kept.length,
    results: unique(kept.flatMap(({ results }) => results)),
    totalResults,
    loading: false,
    loaded: true,
  });

  return undefined;
}

/** The page after the ones shown, at the end. Answers as `reloadPages`. */
export async function addNextPage<T extends SearchItem>(
  list: PagedList<T>,
  ask: AskPage<T>,
  isLatest: () => boolean,
): Promise<TmdbFailure | undefined> {
  if (list.loading || list.loadingMore || !hasMorePages(list)) {
    return undefined;
  }

  list.loadingMore = true;
  list.moreFailed = false;

  const answer = await ask(list.page + 1);

  if (!isLatest()) {
    return undefined;
  }

  list.loadingMore = false;

  if (!answer.ok) {
    list.moreFailed = true;

    return answer.error;
  }

  const { page, results, totalResults } = answer.data;

  Object.assign(list, {
    page,
    results: unique([...list.results, ...results]),
    totalResults,
  });

  return undefined;
}
