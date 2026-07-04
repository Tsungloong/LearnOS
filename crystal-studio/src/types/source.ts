export type WorkspaceStage = 'STANDARD' | 'BUILDING' | 'DEEP_READ' | 'DEBATE';

export interface BaseSource {
  id: string;
  title: string;
  addedAt: number;
  progress: number; // 0-100
  agentSummary: string;
}

export interface PdfSource extends BaseSource {
  type: 'pdf';
  pageCount: number;
  currentPage: number;
}

export interface WebSource extends BaseSource {
  type: 'web';
  url: string;
  domain: string;
}

export interface VideoSource extends BaseSource {
  type: 'video';
  duration: number; // in seconds
  currentTimestamp: number; // in seconds
}

export type SourceAsset = PdfSource | WebSource | VideoSource;
