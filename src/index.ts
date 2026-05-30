import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-itunes-search-results";
const VERSION = "0.1.0";
const SUBJECT_KIND = "itunes.search_result";
const DEFAULT_API_URL = "https://itunes.apple.com";
const DEFAULT_TERM = "jack johnson";
const DEFAULT_COUNTRY = "US";
const DEFAULT_MEDIA = "music";
const DEFAULT_ENTITY = "song";

interface Config {
  apiUrl: string;
  term: string;
  country: string;
  media?: string;
  entity?: string;
  explicit?: string;
  localQuery?: string;
  limit: number;
}

interface ItunesResult {
  wrapperType?: string;
  kind?: string;
  artistType?: string;
  artistId?: number;
  collectionId?: number;
  trackId?: number;
  artistName?: string;
  collectionName?: string;
  trackName?: string;
  artistViewUrl?: string;
  artistLinkUrl?: string;
  collectionViewUrl?: string;
  trackViewUrl?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  collectionPrice?: number;
  trackPrice?: number;
  releaseDate?: string;
  collectionExplicitness?: string;
  trackExplicitness?: string;
  country?: string;
  currency?: string;
  primaryGenreName?: string;
  isStreamable?: boolean;
}

interface ItunesResponse {
  resultCount?: number;
  results?: ItunesResult[];
}

type ItunesIdentityKind = "track" | "collection" | "artist";

interface ItunesIdentity {
  kind: ItunesIdentityKind;
  id: string;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (!Number.isFinite(value) || value === undefined || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("ITUNES_API_URL"), DEFAULT_API_URL),
    term: optionalEnv("ITUNES_TERM") ?? DEFAULT_TERM,
    country: optionalEnv("ITUNES_COUNTRY") ?? DEFAULT_COUNTRY,
    media: optionalEnv("ITUNES_MEDIA") ?? DEFAULT_MEDIA,
    entity: optionalEnv("ITUNES_ENTITY") ?? DEFAULT_ENTITY,
    explicit: optionalEnv("ITUNES_EXPLICIT"),
    localQuery: optionalEnv("ITUNES_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("ITUNES_LIMIT"), 50, 200),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalized(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function identityFromResult(result: ItunesResult): ItunesIdentity | null {
  if (result.trackId !== undefined) return { kind: "track", id: String(result.trackId) };
  if (result.collectionId !== undefined) return { kind: "collection", id: String(result.collectionId) };
  if (result.artistId !== undefined) return { kind: "artist", id: String(result.artistId) };
  return null;
}

function itunesSearchResultSubjectId(identity: ItunesIdentity): string {
  return `${SUBJECT_KIND}:${identity.kind}:${encodePart(identity.id)}`;
}

function parseItunesSearchResultSubjectId(id: string): ItunesIdentity {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const [kindPart, idPart] = raw.split(":");
  if (kindPart !== "track" && kindPart !== "collection" && kindPart !== "artist") {
    throw new Error(`expected id '${SUBJECT_KIND}:<track|collection|artist>:<id>', got '${id}'`);
  }
  const parsedId = decodePart(idPart ?? "").trim();
  if (!parsedId) throw new Error(`expected id '${SUBJECT_KIND}:<track|collection|artist>:<id>', got '${id}'`);
  return { kind: kindPart, id: parsedId };
}

function explicitnessFromResult(result: ItunesResult): string {
  return result.trackExplicitness ?? result.collectionExplicitness ?? "unknown";
}

function nativeStatus(result: ItunesResult): string {
  const explicitness = normalized(explicitnessFromResult(result)) ?? "unknown";
  if (explicitness === "notexplicit") return "not-explicit";
  return explicitness;
}

function statusFromRecord(result: ItunesResult): SubjectStatus {
  return identityFromResult(result) ? "ready" : "blocked";
}

function priorityFromRecord(result: ItunesResult): number {
  if (result.isStreamable === true) return 1;
  if (result.previewUrl) return 2;
  return 3;
}

function resultTitle(result: ItunesResult): string {
  return result.trackName ?? result.collectionName ?? result.artistName ?? "iTunes search result";
}

function resultUrl(result: ItunesResult): string | undefined {
  return result.trackViewUrl ?? result.collectionViewUrl ?? result.artistViewUrl ?? result.artistLinkUrl;
}

function labelsFromRecord(config: Config, result: ItunesResult): string[] {
  const labels = new Set<string>(["itunes", "search-result", `term:${normalized(config.term) ?? "all"}`, `country:${config.country.toLowerCase()}`]);
  if (config.media) labels.add(`media:${normalized(config.media) ?? "unknown"}`);
  if (result.wrapperType) labels.add(`wrapper:${normalized(result.wrapperType) ?? "unknown"}`);
  if (result.kind) labels.add(`kind:${normalized(result.kind) ?? "unknown"}`);
  if (result.primaryGenreName) labels.add(`genre:${normalized(result.primaryGenreName) ?? "unknown"}`);
  labels.add(`explicitness:${nativeStatus(result)}`);
  const identity = identityFromResult(result);
  if (identity) labels.add(`${identity.kind}_id:${identity.id}`);
  return [...labels];
}

function subjectFromRecord(config: Config, result: ItunesResult, fetchedAt = new Date().toISOString()): Subject {
  const identity = identityFromResult(result) ?? { kind: "track", id: "unknown" };
  const releasedAt = result.releaseDate && !Number.isNaN(Date.parse(result.releaseDate)) ? new Date(result.releaseDate).toISOString() : fetchedAt;
  return {
    id: itunesSearchResultSubjectId(identity),
    kind: SUBJECT_KIND,
    title: resultTitle(result),
    description: [result.artistName, result.collectionName, result.primaryGenreName].filter(Boolean).join(" - ") || `iTunes ${identity.kind} ${identity.id}`,
    status: statusFromRecord(result),
    created_at: releasedAt,
    updated_at: fetchedAt,
    labels: labelsFromRecord(config, result),
    assignee: result.artistName,
    url: resultUrl(result),
    native_status: nativeStatus(result),
    priority: priorityFromRecord(result),
    custom: {
      identity_kind: identity.kind,
      identity_id: identity.id,
      wrapper_type: result.wrapperType,
      kind: result.kind,
      artist_id: result.artistId,
      collection_id: result.collectionId,
      track_id: result.trackId,
      artist_name: result.artistName,
      collection_name: result.collectionName,
      track_name: result.trackName,
      release_date: result.releaseDate,
      explicitness: explicitnessFromResult(result),
      primary_genre_name: result.primaryGenreName,
      country: result.country,
      currency: result.currency,
      is_streamable: result.isStreamable,
      preview_url: result.previewUrl,
      artwork_url_100: result.artworkUrl100,
      raw: result,
    },
  };
}

function matchesConfiguredFilters(config: Config, result: ItunesResult): boolean {
  if (!identityFromResult(result)) return false;
  if (config.explicit && nativeStatus(result) !== normalized(config.explicit)) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = Object.values(result).filter((value) => value !== undefined).join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, result: ItunesResult, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, result)) return false;
  const subject = subjectFromRecord(config, result);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((labelName) => labels.has(labelName))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((labelName) => labels.has(labelName))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class ItunesClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`iTunes Search API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(): Promise<ItunesResult[]> {
    const response = await this.requestJson<ItunesResponse>("/search", {
      term: this.config.term,
      country: this.config.country,
      media: this.config.media,
      entity: this.config.entity,
      limit: this.config.limit,
    });
    return response.results ?? [];
  }

  async get(identity: ItunesIdentity): Promise<ItunesResult> {
    const response = await this.requestJson<ItunesResponse>("/lookup", { id: identity.id });
    const record = (response.results ?? []).find((result) => {
      const found = identityFromResult(result);
      return found?.kind === identity.kind && found.id === identity.id;
    });
    if (!record) throw new Error(`iTunes search result not found: ${identity.kind}:${identity.id}`);
    return record;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: ItunesClient; config: Config } | null = null;
  const runtime = (): { client: ItunesClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new ItunesClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records
          .filter((record) => matchesFilters(config, record, params))
          .map((record) => subjectFromRecord(config, record))
          .slice(0, listLimit(params, config.limit)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseItunesSearchResultSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["not-explicit", "explicit", "cleaned", "unknown"],
        status_dispatch_hints: [
          { native_status: "not-explicit", status: "ready" },
          { native_status: "explicit", status: "ready" },
          { native_status: "unknown", status: "ready" },
        ],
        custom_fields: [
          "identity_kind",
          "identity_id",
          "wrapper_type",
          "kind",
          "artist_id",
          "collection_id",
          "track_id",
          "artist_name",
          "collection_name",
          "track_name",
          "release_date",
          "explicitness",
          "primary_genre_name",
          "country",
          "currency",
          "is_streamable",
          "preview_url",
          "artwork_url_100",
          "raw",
        ],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  ItunesClient,
  explicitnessFromResult,
  identityFromResult,
  itunesSearchResultSubjectId,
  labelsFromRecord,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  normalized,
  parseItunesSearchResultSubjectId,
  priorityFromRecord,
  statusFromRecord,
  subjectFromRecord,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "iTunes Search API result subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "ITUNES_TERM", description: `Optional iTunes search term. Defaults to ${DEFAULT_TERM}.`, required: false },
    { name: "ITUNES_COUNTRY", description: `Optional iTunes country code. Defaults to ${DEFAULT_COUNTRY}.`, required: false },
    { name: "ITUNES_MEDIA", description: `Optional iTunes media type. Defaults to ${DEFAULT_MEDIA}.`, required: false },
    { name: "ITUNES_ENTITY", description: `Optional iTunes entity type. Defaults to ${DEFAULT_ENTITY}.`, required: false },
    { name: "ITUNES_EXPLICIT", description: "Optional local explicitness filter such as not-explicit or explicit.", required: false },
    { name: "ITUNES_API_URL", description: `Optional iTunes Search API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "ITUNES_LOCAL_QUERY", description: "Optional local text query applied to iTunes results after fetch.", required: false },
    { name: "ITUNES_LIMIT", description: "Optional maximum result count from 1 to 200. Defaults to 50.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
