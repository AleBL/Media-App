import type { TmdbErrorCode } from '../api';
import { createTmdbClient } from './client';
import { decodeSeasons, MAX_PROGRESS_LENGTH } from './episodes';
import { isSessionExpired } from './login';
import { HTTP_STATUS, toFailure } from './proxy';
import {
  parseAccountListRequest,
  parseMarkRequest,
  parseProgressRequest,
  parseRateRequest,
  parseRecommendationsRequest,
  parseTitleRequest,
  parseWatchedListRequest,
  parseWatchedRequest,
} from './validation';
import { createWatched, requireUserAccess } from './watched';
import {
  clearAccess,
  episodesListCache,
  httpContext,
  readAccess,
  watchedListCache,
  type WebAuthOptions,
} from './web-auth';

export type WebAccountOptions = Omit<WebAuthOptions, 'website'>;

/** Resources that change something at TMDB: POST only. */
const CHANGE_RESOURCES = new Set([
  'mark',
  'rate',
  'unrate',
  'watched-mark',
  'watched-save-progress',
]);

function toBoolean(value: string | null) {
  return value === 'true' ? true : value === 'false' ? false : null;
}

/**
 * The account lists, ratings and watched titles for the web version, with
 * the session the site keeps in a cookie (web-auth.ts). Parameters are
 * validated like the desktop IPC.
 *
 *   GET  ?resource=states&type=movie&id=603
 *   GET  ?resource=list&list=watchlist&type=movie&page=1&language=en
 *   POST ?resource=mark&list=watchlist&type=movie&id=603&value=true
 *   POST ?resource=rate&type=movie&id=603&value=8.5
 *   POST ?resource=unrate&type=movie&id=603
 *   GET  ?resource=recommendations&type=movie&language=en
 *   GET  ?resource=watched-state&type=movie&id=603
 *   POST ?resource=watched-mark&type=movie&id=603&value=true&date=2026-11-16&language=en
 *   GET  ?resource=watched-list&page=1&language=en
 *   GET  ?resource=watched-progress
 *   POST ?resource=watched-save-progress&id=1396&seasons=1:1-7,9;2:1&date=2026-11-20&language=en
 */
export function createWebAccount(options: WebAccountOptions) {
  const credential = options.credential?.trim() || null;
  const tmdb = createTmdbClient({
    getCredential: () => credential,
    fetch: options.fetch ?? ((url, init) => fetch(url, init)),
    baseUrl: options.baseUrl,
    // A function has a few seconds, and a change makes two requests.
    timeoutMs: 4000,
    retries: 0,
  });
  const watched = createWatched(tmdb);

  return async function handle(request: Request): Promise<Response> {
    const http = httpContext(request);
    const params = new URL(request.url).searchParams;
    const resource = params.get('resource');
    const isChange = CHANGE_RESOURCES.has(resource ?? '');
    const failWith = (code: TmdbErrorCode) =>
      http.json({ ok: false, error: { code } }, HTTP_STATUS[code]);
    /** What `ask` gives for a valid request; null for a change. */
    const answer = async <T>(
      asked: T | null,
      ask: (asked: T) => Promise<unknown>,
    ) =>
      asked === null
        ? failWith('invalid-request')
        : http.json({ ok: true, data: (await ask(asked)) ?? null });
    /** Throws for whoever has no v4 token: asked once the request is valid. */
    const user = () => requireUserAccess(readAccess(http));

    if (request.method !== (isChange ? 'POST' : 'GET')) {
      return http.reject(405, isChange ? 'POST' : 'GET');
    }

    // Only the app itself may change anything, whatever SameSite does.
    if (isChange && request.headers.get('origin') !== http.origin) {
      return http.reject(403);
    }

    const sessionId = http.getCookie('session');

    if (!sessionId) {
      return failWith('signed-out');
    }

    const title = {
      type: params.get('type'),
      id: Number(params.get('id')),
    };

    // Awaited in here, for the catch below to answer their failures.
    try {
      switch (resource) {
        case 'states':
          return await answer(parseTitleRequest(title), (asked) =>
            tmdb.accountStates(sessionId, asked),
          );

        case 'mark':
          return await answer(
            parseMarkRequest({
              ...title,
              list: params.get('list'),
              value: toBoolean(params.get('value')),
            }),
            async (asked) => {
              // The lists need the account id, which the cookie does not keep.
              const account = await tmdb.account(sessionId);

              await tmdb.mark(sessionId, account.id, asked);
            },
          );

        case 'rate':
        case 'unrate':
          return await answer(
            parseRateRequest({
              ...title,
              value: resource === 'rate' ? Number(params.get('value')) : null,
            }),
            (asked) => tmdb.rate(sessionId, asked),
          );

        case 'list':
          return await answer(
            parseAccountListRequest({
              list: params.get('list'),
              type: params.get('type'),
              page: Number(params.get('page')),
              language: params.get('language'),
            }),
            async (asked) => {
              const account = await tmdb.account(sessionId);

              return tmdb.accountList(sessionId, account.id, asked);
            },
          );

        case 'recommendations':
          return await answer(
            parseRecommendationsRequest({
              type: params.get('type'),
              language: params.get('language'),
            }),
            (asked) => {
              const { accessToken, accountObjectId } = user();

              return tmdb.recommendations(accessToken, accountObjectId, asked);
            },
          );

        case 'watched-state':
          return await answer(parseTitleRequest(title), (asked) =>
            watched.state(user(), watchedListCache(http), asked),
          );

        case 'watched-mark':
          return await answer(
            parseWatchedRequest({
              ...title,
              value: toBoolean(params.get('value')),
              date: params.get('date'),
              language: params.get('language'),
            }),
            (asked) => watched.mark(user(), watchedListCache(http), asked),
          );

        case 'watched-list':
          return await answer(
            parseWatchedListRequest({
              page: Number(params.get('page')),
              language: params.get('language'),
            }),
            (asked) => watched.list(user(), watchedListCache(http), asked),
          );

        case 'watched-progress':
          return http.json({
            ok: true,
            data: await watched.progress(user(), episodesListCache(http)),
          });

        case 'watched-save-progress': {
          // The seasons as in the comment (episodes.ts), read only when they
          // could be one.
          const text = params.get('seasons') ?? '';
          const parsed = parseProgressRequest({
            id: title.id,
            seasons:
              text.length <= MAX_PROGRESS_LENGTH ? decodeSeasons(text) : null,
            date: params.get('date'),
            language: params.get('language'),
          });

          return await answer(parsed, (asked) =>
            watched.saveProgress(user(), episodesListCache(http), asked),
          );
        }

        default:
          return failWith('invalid-request');
      }
    } catch (error) {
      // Ended on the TMDB website or in another browser: forget it here too.
      if (isSessionExpired(error)) {
        clearAccess(http);

        return failWith('signed-out');
      }

      const failure = toFailure(error);

      return http.json(
        { ok: false, error: failure },
        HTTP_STATUS[failure.code],
      );
    }
  };
}
