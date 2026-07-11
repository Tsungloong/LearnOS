export type LearnOSStudentId = string;
export type LearnOSSourceId = string;
export type LearnOSSourceChunkId = string;

export type LearnOSSourceStatus =
  | "pending"
  | "parsing"
  | "ready"
  | "error";

export type LearnOSSourceKind =
  | "pdf"
  | "markdown"
  | "text"
  | "html"
  | "unknown";

export type LearnOSSourceInput =
  | {
      kind: "session_file";
      sessionFileId: string;
      sessionPath?: string;
    }
  | {
      kind: "inline_text";
      content: string;
      filename?: string;
      mediaType?: "text/plain" | "text/markdown" | "text/html";
    };

export interface LearnOSSourceFileRef {
  sessionFileId?: string;
  sessionPath?: string;
  displayName?: string;
  filename?: string;
  mime?: string;
  ext?: string;
  size?: number | null;
  sourceKey?: string;
}

export interface LearnOSSourceError {
  code:
    | "unsupported_format"
    | "file_not_found"
    | "parse_failed"
    | "empty_content"
    | "limit_exceeded"
    | "invalid_source";
  message: string;
  at: string;
}

export interface LearnOSSourceStats {
  charCount: number;
  chunkCount: number;
  pageCount?: number;
  truncated?: boolean;
}

export interface LearnOSSourceMetadata {
  schemaVersion: 1;
  sourceId: LearnOSSourceId;
  studentId: LearnOSStudentId;
  title: string;
  kind: LearnOSSourceKind;
  status: LearnOSSourceStatus;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  parseStartedAt?: string;
  indexedAt?: string;
  file?: LearnOSSourceFileRef;
  stats?: LearnOSSourceStats;
  error?: LearnOSSourceError;
}

export interface LearnOSCitationAnchor {
  sourceId: LearnOSSourceId;
  chunkId: LearnOSSourceChunkId;
  startOffset: number;
  endOffset: number;
  pageNumber?: number;
  heading?: string;
  textHash: string;
}

export interface LearnOSSourceChunk {
  schemaVersion: 1;
  chunkId: LearnOSSourceChunkId;
  sourceId: LearnOSSourceId;
  studentId: LearnOSStudentId;
  ordinal: number;
  text: string;
  excerpt: string;
  tokensEstimate: number;
  anchor: LearnOSCitationAnchor;
  createdAt: string;
}

export interface LearnOSSourceRef {
  sourceId: LearnOSSourceId;
  chunkId: LearnOSSourceChunkId;
  title: string;
  kind: LearnOSSourceKind;
  excerpt: string;
  confidence: number;
  locator?: string;
  anchor: LearnOSCitationAnchor;
}

export interface CreateLearnOSSourceRequest {
  studentId?: LearnOSStudentId;
  title?: string;
  tags?: string[];
  input: LearnOSSourceInput;
  parseNow?: boolean;
}

export interface CreateLearnOSSourceResponse {
  ok: true;
  studentId: LearnOSStudentId;
  source: LearnOSSourceMetadata;
  chunks?: LearnOSSourceChunk[];
}

export interface ListLearnOSSourcesResponse {
  ok: true;
  studentId: LearnOSStudentId;
  items: LearnOSSourceMetadata[];
}

export interface DeleteLearnOSSourceResponse {
  ok: true;
  studentId: LearnOSStudentId;
  sourceId: LearnOSSourceId;
  deleted: boolean;
}

export interface ReindexLearnOSSourceRequest {
  studentId?: LearnOSStudentId;
}

export interface ReindexLearnOSSourceResponse {
  ok: true;
  studentId: LearnOSStudentId;
  source: LearnOSSourceMetadata;
  chunks: LearnOSSourceChunk[];
}

export interface SearchLearnOSSourcesRequest {
  studentId?: LearnOSStudentId;
  query: string;
  sourceIds?: LearnOSSourceId[];
  chunkIds?: LearnOSSourceChunkId[];
  limit?: number;
  minScore?: number;
}

export interface LearnOSSourceSearchResult {
  source: LearnOSSourceMetadata;
  chunk: LearnOSSourceChunk;
  score: number;
  ref: LearnOSSourceRef;
}

export interface SearchLearnOSSourcesResponse {
  ok: true;
  studentId: LearnOSStudentId;
  query: string;
  results: LearnOSSourceSearchResult[];
}

export interface LearnOSTurnSourceContext {
  sourceIds: LearnOSSourceId[];
  refs: LearnOSSourceRef[];
  injected: boolean;
  skippedReason?: "no_session_path" | "bus_unavailable" | "no_ready_sources" | "empty_results";
}

export interface LearnOSTurnWithSourcesRequest {
  studentId?: LearnOSStudentId;
  message?: string;
  learningSignal?: string;
  topic?: string;
  resourceGateMode?: "off" | "manual" | "strict_review" | "test_mode";
  repeatedConfusionCount?: number;
  recentOfferCount?: number;
  evidenceCount?: number;
  userConfirmedProfile?: boolean;
  explicitResourceRequest?: boolean;
  practiceFailed?: boolean;
  pathRequiresResource?: boolean;

  sessionPath?: string;
  sourceIds?: LearnOSSourceId[];
  sourceQuery?: string;
  sourceRefs?: LearnOSSourceRef[];
}
