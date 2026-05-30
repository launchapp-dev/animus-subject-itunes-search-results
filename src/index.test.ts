import { describe, expect, it } from "vitest";
import {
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
  subjectFromRecord,
} from "./index";

const config = {
  apiUrl: "https://itunes.apple.com",
  term: "jack johnson",
  country: "US",
  media: "music",
  entity: "song",
  limit: 50,
};

const record = {
  wrapperType: "track",
  kind: "song",
  artistId: 909253,
  collectionId: 1469577723,
  trackId: 1469577741,
  artistName: "Jack Johnson",
  collectionName: "Jack Johnson and Friends",
  trackName: "Upside Down",
  trackViewUrl: "https://music.apple.com/us/album/upside-down/1469577723?i=1469577741&uo=4",
  previewUrl: "https://example.com/preview.m4a",
  releaseDate: "2005-01-01T12:00:00Z",
  trackExplicitness: "notExplicit",
  country: "USA",
  currency: "USD",
  primaryGenreName: "Rock",
  isStreamable: true,
};

describe("iTunes search result helpers", () => {
  it("builds and parses subject ids", () => {
    expect(identityFromResult(record)).toEqual({ kind: "track", id: "1469577741" });
    expect(itunesSearchResultSubjectId({ kind: "track", id: "1469577741" })).toBe("itunes.search_result:track:1469577741");
    expect(parseItunesSearchResultSubjectId("itunes.search_result:track:1469577741")).toEqual({ kind: "track", id: "1469577741" });
    expect(normalized("notExplicit")).toBe("notexplicit");
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(config, record, "2026-05-30T00:00:00.000Z");
    expect(subject.id).toBe("itunes.search_result:track:1469577741");
    expect(subject.kind).toBe("itunes.search_result");
    expect(subject.title).toBe("Upside Down");
    expect(subject.status).toBe("ready");
    expect(subject.native_status).toBe("not-explicit");
    expect(subject.priority).toBe(1);
    expect(subject.assignee).toBe("Jack Johnson");
    expect(subject.custom?.track_id).toBe(1469577741);
  });

  it("maps explicitness and priority", () => {
    expect(explicitnessFromResult(record)).toBe("notExplicit");
    expect(nativeStatus(record)).toBe("not-explicit");
    expect(priorityFromRecord(record)).toBe(1);
    expect(priorityFromRecord({ ...record, isStreamable: false })).toBe(2);
    expect(priorityFromRecord({ ...record, isStreamable: false, previewUrl: undefined })).toBe(3);
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(config, record)).toContain("track_id:1469577741");
    expect(labelsFromRecord(config, record)).toContain("genre:rock");
    expect(matchesConfiguredFilters({ ...config, explicit: "not-explicit", localQuery: "Upside" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, explicit: "explicit" }, record)).toBe(false);
    expect(matchesFilters(config, record, { labels_all: ["itunes", "search-result", "genre:rock"] })).toBe(true);
    expect(matchesFilters(config, record, { assignee: ["Other Artist"] })).toBe(false);
    expect(listLimit({ limit: 2 }, 50)).toBe(2);
    expect(listLimit({ limit: 500 }, 50)).toBe(50);
  });
});
