export interface AppConfig {
  ticktickClientId?: string;
  ticktickClientSecret?: string;
  ticktickInboxProjectId?: string;
  ticktickNextActionProjectId?: string;
  ticktickProjectsProjectId?: string;
  ticktickProjectsGroupId?: string;
  heatmapCompletedReward: number;
  heatmapInboxPenalty: number;
  heatmapStaleNextActionPenalty: number;
  heatmapStaleProjectPenalty: number;
  heatmapBacklogFilterPenalty: number;
  heatmapBacklogTag: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  dailyReportTime: string;
  ticktickRedirectUri: string;
  timezone: string;
}

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  tokenType?: string;
  expiresAt?: string;
}

export interface NormalizedTask {
  id: string;
  title: string;
  projectId?: string;
  status?: number;
  isCompleted: boolean;
  completedAt?: string;
  createdAt?: string;
  modifiedAt?: string;
  tags?: string[];
  raw?: unknown;
}

export interface TickTickProjectInfo {
  id: string;
  name: string;
  groupId?: string;
  closed?: boolean;
  kind?: string;
  createdAt?: string;
  modifiedAt?: string;
}

export interface TaskSnapshot {
  id: string;
  capturedAt: string;
  tasks: NormalizedTask[];
  failedProjectIds?: string[];
}

export interface CompletedTaskEvent {
  id: string;
  taskId?: string;
  title: string;
  completedAt: string;
  source: "manual" | "ticktick";
  raw?: unknown;
}

export interface TaskProvider {
  listProjects(): Promise<TickTickProjectInfo[]>;
  getProjectData(projectId: string): Promise<NormalizedTask[]>;
  listCompletedTasks(filter: {
    projectIds?: string[];
    startDate?: string;
    endDate?: string;
  }): Promise<NormalizedTask[]>;
  filterTasks(filter: {
    projectIds?: string[];
    startDate?: string;
    endDate?: string;
    priority?: number[];
    tag?: string[];
    status?: number[];
  }): Promise<NormalizedTask[]>;
}

export interface CompletedTaskRepository {
  listCompletedEvents(): Promise<CompletedTaskEvent[]>;
  saveCompletedEvents(events: CompletedTaskEvent[]): Promise<void>;
}

export interface ReportRenderer {
  render(report: ProductivityReport): string;
}

export interface ProductivityReport {
  dateKey: string;
  completedCount: number;
  tasks: CompletedTaskEvent[];
  hasEnoughHistory: boolean;
  inboxOpenTaskCount?: number;
  inboxProjectName?: string;
  inboxError?: string;
  staleness?: StalenessReport;
}

export interface StaleTaskReportItem {
  title: string;
  projectName?: string;
  daysSinceModified: number;
  staleScore: number;
  modifiedAt?: string;
}

export interface StaleProjectReportItem {
  name: string;
  daysWithoutProgress: number;
  staleScore: number;
  lastActivityAt?: string;
}

export interface StalenessReport {
  nextActionProjectName?: string;
  nextActionStaleTasks: StaleTaskReportItem[];
  projectFolderName?: string;
  staleProjects: StaleProjectReportItem[];
  backlogFilterName?: string;
  backlogFilterStaleTasks: StaleTaskReportItem[];
  errors: string[];
}

export interface DailyMetricsObservation {
  dateKey: string;
  observedAt: string;
  inboxOpenTaskCount: number;
  inboxPenaltyPoints: number;
  staleNextActionCount: number;
  staleNextActionPenaltyPoints: number;
  staleProjectCount: number;
  staleProjectPenaltyPoints: number;
  backlogFilterStaleCount: number;
  backlogFilterPenaltyPoints: number;
  backlogFilterStaleTasks?: StaleTaskReportItem[];
}

export interface HeatmapDay {
  dateKey: string;
  score: number;
  rawScore: number;
  level: number;
  completedCount: number;
  inboxOpenTaskCount: number;
  staleNextActionCount: number;
  staleProjectCount: number;
  backlogFilterStaleCount: number;
  backlogFilterStaleTasks?: StaleTaskReportItem[];
  rewardPoints: number;
  penaltyPoints: number;
  observed: boolean;
}
