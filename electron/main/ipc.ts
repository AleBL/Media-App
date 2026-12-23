import {
  IPC,
  type CredentialStatus,
  type Genre,
  type MediaAppApi,
  type NativeTheme,
  type Result,
  type SessionState,
  type TmdbFailure,
  type UpdateState,
} from '../../shared/api';
import { isNativeTheme } from './security';
import { TmdbError } from '../../shared/tmdb/client';
import {
  parseAccountListRequest,
  parseApiKey,
  parseDetailsRequest,
  parseDiscoverFiltersRequest,
  parseDiscoverRequest,
  parseLanguage,
  parseListRequest,
  parseMarkRequest,
  parsePersonRequest,
  parseProgressRequest,
  parseSeasonRequest,
  parseRateRequest,
  parseRecommendationsRequest,
  parseSearchRequest,
  parseTitleRequest,
  parseWatchedListRequest,
  parseWatchedRequest,
} from '../../shared/tmdb/validation';

/** The part of an IPC event that the handlers look at. */
export interface IpcEvent {
  senderFrame: { url: string } | null;
}

/** The part of Electron's ipcMain that the handlers are registered on. */
export interface IpcRegistry {
  on(
    channel: string,
    listener: (event: IpcEvent, ...args: unknown[]) => void,
  ): unknown;
  handle(
    channel: string,
    listener: (event: IpcEvent, ...args: unknown[]) => unknown,
  ): void;
}

/** The same calls as the renderer's api, which throw instead of a Result. */
type Throwing<Api> = {
  [Name in keyof Api]: Api[Name] extends (
    ...args: infer Args
  ) => Promise<Result<infer Data>>
    ? (...args: Args) => Promise<Data>
    : never;
};

export interface IpcServices {
  /** True when the message comes from the app's own page. */
  isTrustedSender(url: string): boolean;
  setNativeTheme(theme: NativeTheme): void;
  /** Forgets the genres kept on disk and the images Chromium kept. */
  clearCache(): Promise<null>;
  tmdb: Omit<Throwing<MediaAppApi['tmdb']>, 'genres'>;
  genres: { get(language: string): Promise<Genre[]> };
  /**
   * With the session of whoever signed in; `signed-out` otherwise. The
   * recommendations also need their access token: `sign-in-again`.
   */
  account: Throwing<MediaAppApi['account']>;
  /** With the access token of the user; `sign-in-again` without it. */
  watched: Throwing<MediaAppApi['watched']>;
  credentials: {
    status(): CredentialStatus;
    save(apiKey: string): Promise<CredentialStatus>;
    clear(): Promise<CredentialStatus>;
  };
  auth: {
    getSession(): SessionState;
    login(language: string): Promise<SessionState>;
    confirmManual(): Promise<SessionState>;
    cancelLogin(): SessionState;
    logout(): Promise<SessionState>;
    remember(): Promise<SessionState>;
  };
  updates: {
    getState(): UpdateState;
    install(): Promise<void>;
  };
}

const NO_CREDENTIAL: CredentialStatus = {
  hasKey: false,
  persisted: false,
  encrypted: false,
  builtIn: false,
};

const NO_SESSION: SessionState = { status: 'anonymous' };

const NO_UPDATE: UpdateState = { status: 'idle' };

const INVALID_REQUEST: Result<never> = {
  ok: false,
  error: { code: 'invalid-request' },
};

/** For the channels that are asked nothing in particular. */
const noRequest = () => true;

function toFailure(error: unknown): TmdbFailure {
  if (error instanceof TmdbError) {
    return { code: error.code, status: error.status, message: error.message };
  }

  return {
    code: 'server',
    message: error instanceof Error ? error.message : String(error),
  };
}

async function toResult<T>(task: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await task() };
  } catch (error) {
    return { ok: false, error: toFailure(error) };
  }
}

/**
 * Connects the channels of shared/api.ts to the services. Every handler
 * checks who is asking and validates what was sent before acting on it.
 */
export function registerIpc(ipc: IpcRegistry, services: IpcServices) {
  const { tmdb, genres, account, watched, credentials, auth, updates } =
    services;
  const isTrusted = (event: IpcEvent) =>
    event.senderFrame !== null &&
    services.isTrustedSender(event.senderFrame.url);

  /** Answers a Result, once the request is trusted and valid. */
  function handle<T>(
    channel: string,
    parse: (value: unknown) => T | null,
    ask: (request: T) => Promise<unknown>,
  ) {
    ipc.handle(channel, (event, value) => {
      const request = isTrusted(event) ? parse(value) : null;

      return request === null ? INVALID_REQUEST : toResult(() => ask(request));
    });
  }

  ipc.on(IPC.setNativeTheme, (event, theme) => {
    if (isTrusted(event) && isNativeTheme(theme)) {
      services.setNativeTheme(theme);
    }
  });

  handle(IPC.clearCache, noRequest, () => services.clearCache());

  handle(IPC.tmdbSearch, parseSearchRequest, tmdb.search);
  handle(IPC.tmdbGenres, parseLanguage, genres.get);
  handle(IPC.tmdbDetails, parseDetailsRequest, tmdb.details);
  handle(IPC.tmdbPerson, parsePersonRequest, tmdb.person);
  handle(IPC.tmdbSeason, parseSeasonRequest, tmdb.season);
  handle(IPC.tmdbDiscover, parseDiscoverRequest, tmdb.discover);
  handle(
    IPC.tmdbDiscoverFilters,
    parseDiscoverFiltersRequest,
    tmdb.discoverFilters,
  );
  handle(IPC.tmdbList, parseListRequest, tmdb.list);
  handle(IPC.tmdbRegions, noRequest, () => tmdb.regions());

  handle(IPC.accountStates, parseTitleRequest, account.states);
  handle(IPC.accountMark, parseMarkRequest, account.mark);
  handle(IPC.accountRate, parseRateRequest, account.rate);
  handle(IPC.accountList, parseAccountListRequest, account.list);
  handle(
    IPC.accountRecommendations,
    parseRecommendationsRequest,
    account.recommendations,
  );

  handle(IPC.watchedState, parseTitleRequest, watched.state);
  handle(IPC.watchedMark, parseWatchedRequest, watched.mark);
  handle(IPC.watchedList, parseWatchedListRequest, watched.list);
  handle(IPC.watchedProgress, noRequest, () => watched.progress());
  handle(IPC.watchedSaveProgress, parseProgressRequest, watched.saveProgress);

  ipc.handle(IPC.credentialStatus, (event) =>
    isTrusted(event) ? credentials.status() : NO_CREDENTIAL,
  );

  ipc.handle(IPC.credentialSave, (event, value) => {
    if (!isTrusted(event)) {
      return NO_CREDENTIAL;
    }

    const apiKey = parseApiKey(value);

    // A key that does not look like one is not saved: the status stays as is.
    return apiKey ? credentials.save(apiKey) : credentials.status();
  });

  ipc.handle(IPC.credentialClear, (event) =>
    isTrusted(event) ? credentials.clear() : NO_CREDENTIAL,
  );

  ipc.handle(IPC.authSession, (event) =>
    isTrusted(event) ? auth.getSession() : NO_SESSION,
  );

  // The language only picks the text of the page that the browser shows at
  // the end, so an unknown one is no reason to refuse the login.
  ipc.handle(IPC.authLogin, (event, value) =>
    isTrusted(event) ? auth.login(parseLanguage(value) ?? 'en') : NO_SESSION,
  );

  ipc.handle(IPC.authConfirm, (event) =>
    isTrusted(event) ? auth.confirmManual() : NO_SESSION,
  );

  ipc.handle(IPC.authCancel, (event) =>
    isTrusted(event) ? auth.cancelLogin() : NO_SESSION,
  );

  ipc.handle(IPC.authLogout, (event) =>
    isTrusted(event) ? auth.logout() : NO_SESSION,
  );

  ipc.handle(IPC.authRemember, (event) =>
    isTrusted(event) ? auth.remember() : NO_SESSION,
  );

  ipc.handle(IPC.updatesState, (event) =>
    isTrusted(event) ? updates.getState() : NO_UPDATE,
  );

  ipc.handle(IPC.updatesInstall, async (event) => {
    if (isTrusted(event)) {
      await updates.install();
    }
  });
}
