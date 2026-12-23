import type { Result, TmdbErrorCode, TmdbFailure } from '../api';
import { createTmdbClient, TmdbError, type FetchLike } from './client';
import {
  parseDetailsRequest,
  parseDiscoverFiltersRequest,
  parseDiscoverRequest,
  parsePersonRequest,
  parseSeasonRequest,
  parseLanguage,
  parseListRequest,
  parseSearchRequest,
} from './validation';

export interface TmdbProxyOptions {
  /** The server's TMDB credential, when configured. */
  credential: string | undefined;
  fetch?: FetchLike;
  baseUrl?: string;
}

// A credential TMDB refuses is the site's problem, so it is a 502, not a
// 401: only a missing or expired session is.
export const HTTP_STATUS: Record<TmdbErrorCode, number> = {
  'invalid-request': 400,
  'not-found': 404,
  'rate-limited': 429,
  'missing-credential': 503,
  unauthorized: 502,
  server: 502,
  network: 502,
  timeout: 504,
  'signed-out': 401,
  'sign-in-again': 403,
};

// The same for everyone, so the CDN caches them; the browser always asks.
const SEARCH_CACHE =
  'public, max-age=0, s-maxage=300, stale-while-revalidate=3600';
const GENRES_CACHE =
  'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800';
const DETAILS_CACHE =
  'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400';
const LIST_CACHE =
  'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400';

function jsonResponse(
  status: number,
  body: Result<unknown>,
  cache = 'no-store',
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function errorResponse(
  error: TmdbFailure,
  headers: Record<string, string> = {},
) {
  const response = jsonResponse(HTTP_STATUS[error.code], { ok: false, error });

  for (const [name, value] of Object.entries(headers)) {
    response.headers.set(name, value);
  }

  return response;
}

export function toFailure(error: unknown): TmdbFailure {
  if (error instanceof TmdbError) {
    return {
      code: error.code,
      status: error.status,
      // TMDB's message, when it sent one.
      message: error.message === error.code ? undefined : error.message,
    };
  }

  // Unexpected errors reveal nothing.
  return { code: 'server' };
}

/** What TMDB gives for a valid request, kept by the CDN for a while. */
async function answer<T>(
  asked: T | null,
  ask: (asked: T) => Promise<unknown>,
  cache: string,
) {
  return asked === null
    ? errorResponse({ code: 'invalid-request' })
    : jsonResponse(200, { ok: true, data: await ask(asked) }, cache);
}

/** A number of the query, or nothing when it is not there. */
const optionalNumber = (value: string | null) =>
  value === null ? undefined : Number(value);

/** Ids joined by commas, or nothing when they are not there. */
const optionalIds = (value: string | null) =>
  value === null ? undefined : value.split(',').map(Number);

/**
 * Answers the TMDB requests of the web version with the server's credential
 * (a browser cannot hold one). Not a general proxy: only what the app does,
 * validated like the desktop IPC.
 *
 *   GET ?resource=search&type=movie&query=matrix&page=1&language=en
 *   GET ?resource=search&type=tv&query=office&page=1&language=en&year=2005
 *   GET ?resource=search&type=multi&query=keanu&page=1&language=en
 *   GET ?resource=discover&type=tv&page=1&language=en&region=BR&sort=rating
 *       &genres=18,80&from=1990&to=1999&rating=7&original=ko&age=14
 *       &providers=8,119
 *   GET ?resource=discover-filters&type=tv&language=en&region=BR
 *   GET ?resource=genres&language=en
 *   GET ?resource=regions
 *   GET ?resource=details&type=movie&id=603&language=en&region=US
 *   GET ?resource=person&id=6384&language=en
 *   GET ?resource=season&id=1396&season=2&language=pt-BR
 *   GET ?resource=list&list=trending&language=en
 *   GET ?resource=list&list=now-playing&language=pt-BR&region=BR
 */
export function createTmdbProxy(options: TmdbProxyOptions) {
  const credential = options.credential?.trim() || null;
  const client = createTmdbClient({
    getCredential: () => credential,
    fetch: options.fetch ?? ((url, init) => fetch(url, init)),
    baseUrl: options.baseUrl,
    // A function has a few seconds: retrying a 429 is left to the caller.
    retries: 0,
  });

  return async function handle(request: Request): Promise<Response> {
    if (request.method !== 'GET') {
      return errorResponse({ code: 'invalid-request' }, { Allow: 'GET' });
    }

    const params = new URL(request.url).searchParams;

    // Awaited in here, for the catch below to answer their failures.
    try {
      switch (params.get('resource')) {
        case 'search':
          return await answer(
            parseSearchRequest({
              type: params.get('type'),
              query: params.get('query'),
              page: Number(params.get('page')),
              language: params.get('language'),
              year: optionalNumber(params.get('year')),
            }),
            client.search,
            SEARCH_CACHE,
          );

        case 'discover':
          return await answer(
            parseDiscoverRequest({
              type: params.get('type'),
              page: Number(params.get('page')),
              language: params.get('language'),
              region: params.get('region'),
              sort: params.get('sort'),
              genres: optionalIds(params.get('genres')),
              fromYear: optionalNumber(params.get('from')),
              toYear: optionalNumber(params.get('to')),
              minRating: optionalNumber(params.get('rating')),
              originalLanguage: params.get('original') ?? undefined,
              ageRating: params.get('age') ?? undefined,
              providers: optionalIds(params.get('providers')),
            }),
            client.discover,
            SEARCH_CACHE,
          );

        // Change as rarely as the genres.
        case 'discover-filters':
          return await answer(
            parseDiscoverFiltersRequest({
              type: params.get('type'),
              language: params.get('language'),
              region: params.get('region'),
            }),
            client.discoverFilters,
            GENRES_CACHE,
          );

        case 'genres':
          return await answer(
            parseLanguage(params.get('language')),
            client.genres,
            GENRES_CACHE,
          );

        // Change as rarely as the genres.
        case 'regions':
          return jsonResponse(
            200,
            { ok: true, data: await client.regions() },
            GENRES_CACHE,
          );

        case 'details':
          return await answer(
            parseDetailsRequest({
              type: params.get('type'),
              id: Number(params.get('id')),
              language: params.get('language'),
              region: params.get('region'),
            }),
            client.details,
            DETAILS_CACHE,
          );

        case 'person':
          return await answer(
            parsePersonRequest({
              id: Number(params.get('id')),
              language: params.get('language'),
            }),
            client.person,
            DETAILS_CACHE,
          );

        case 'season':
          return await answer(
            parseSeasonRequest({
              id: Number(params.get('id')),
              // Missing is no season: Number(null) would be the specials.
              season: optionalNumber(params.get('season')),
              language: params.get('language'),
            }),
            client.season,
            DETAILS_CACHE,
          );

        case 'list':
          return await answer(
            parseListRequest({
              list: params.get('list'),
              language: params.get('language'),
              region: params.get('region') ?? undefined,
            }),
            client.list,
            LIST_CACHE,
          );

        default:
          return errorResponse({ code: 'invalid-request' });
      }
    } catch (error) {
      return errorResponse(toFailure(error));
    }
  };
}
