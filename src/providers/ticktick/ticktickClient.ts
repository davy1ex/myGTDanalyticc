import type {
  AppConfig,
  NormalizedTask,
  OAuthTokens,
  TaskProvider,
  TickTickProjectInfo,
} from "../../types.js";

const API_BASE_URL = "https://api.ticktick.com/open/v1";
const AUTH_URL = "https://ticktick.com/oauth/authorize";
const TOKEN_URL = "https://ticktick.com/oauth/token";

interface TickTickProject {
  id: string;
  name?: string;
  groupId?: string;
  closed?: boolean;
  kind?: string;
  createdTime?: string;
  modifiedTime?: string;
}

interface TickTickTask {
  id: string;
  title?: string;
  projectId?: string;
  status?: number;
  completedTime?: string;
  completedAt?: string;
  createdTime?: string;
  modifiedTime?: string;
  tags?: string[];
}

export function buildAuthorizeUrl(config: AppConfig, state?: string): string {
  if (!config.ticktickClientId) {
    throw new Error("TICKTICK_CLIENT_ID is required");
  }

  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", config.ticktickClientId);
  url.searchParams.set("scope", "tasks:read tasks:write");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", config.ticktickRedirectUri);
  if (state) {
    url.searchParams.set("state", state);
  }

  return url.toString();
}

export async function exchangeCodeForTokens(
  config: AppConfig,
  code: string,
): Promise<OAuthTokens> {
  if (!config.ticktickClientId || !config.ticktickClientSecret) {
    throw new Error("TICKTICK_CLIENT_ID and TICKTICK_CLIENT_SECRET are required");
  }

  const body = new URLSearchParams({
    client_id: config.ticktickClientId,
    client_secret: config.ticktickClientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: config.ticktickRedirectUri,
  });

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!response.ok) {
    throw new Error(`TickTick token exchange failed: ${response.status}`);
  }

  const json = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    token_type?: string;
    expires_in?: number;
  };

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    tokenType: json.token_type,
    expiresAt: json.expires_in
      ? new Date(Date.now() + json.expires_in * 1000).toISOString()
      : undefined,
  };
}

export class TickTickApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly path: string,
    public readonly responseText?: string,
  ) {
    super(message);
    this.name = "TickTickApiError";
  }
}

export class TickTickClient implements TaskProvider {
  constructor(private readonly tokens: OAuthTokens) {}

  async listProjects(): Promise<TickTickProjectInfo[]> {
    const projects = await this.get<TickTickProject[]>("/project");
    return projects.map((project) => ({
      id: project.id,
      name: project.name ?? project.id,
      groupId: project.groupId,
      closed: project.closed,
      kind: project.kind,
      createdAt: project.createdTime,
      modifiedAt: project.modifiedTime,
    }));
  }

  async getProjectData(projectId: string): Promise<NormalizedTask[]> {
    const data = await this.get<{ tasks?: TickTickTask[]; columns?: unknown[] }>(
      `/project/${encodeURIComponent(projectId)}/data`,
    );

    return (data.tasks ?? []).map((task) =>
      this.normalizeTask({ ...task, projectId: task.projectId ?? projectId }),
    );
  }

  async listCompletedTasks(filter: {
    projectIds?: string[];
    startDate?: string;
    endDate?: string;
  }): Promise<NormalizedTask[]> {
    const tasks = await this.post<TickTickTask[]>("/task/completed", filter);
    return tasks.map((task) => this.normalizeTask(task));
  }

  async filterTasks(filter: {
    projectIds?: string[];
    startDate?: string;
    endDate?: string;
    priority?: number[];
    tag?: string[];
    status?: number[];
  }): Promise<NormalizedTask[]> {
    const tasks = await this.post<TickTickTask[]>("/task/filter", filter);
    return tasks.map((task) => this.normalizeTask(task));
  }

  private async get<T>(path: string): Promise<T> {
    return this.request<T>("GET", path);
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>("POST", path, body);
  }

  private normalizeTask(task: TickTickTask): NormalizedTask {
    return {
      id: task.id,
      title: task.title ?? "(untitled)",
      projectId: task.projectId,
      status: task.status,
      isCompleted: task.status === 2 || Boolean(task.completedTime ?? task.completedAt),
      completedAt: task.completedTime ?? task.completedAt,
      createdAt: task.createdTime,
      modifiedAt: task.modifiedTime,
      tags: task.tags ?? [],
      raw: task,
    };
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<T> {
    let lastError: TickTickApiError | undefined;

    const maxAttempts = path === "/project" ? 4 : 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.tokens.accessToken}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

      if (response.ok) {
        return (await response.json()) as T;
      }

      const text = await response.text();
      lastError = new TickTickApiError(
        `TickTick API request failed: ${response.status} ${path}`,
        response.status,
        path,
        text.slice(0, 500),
      );

      if (!shouldRetry(response.status) || attempt === maxAttempts) {
        throw lastError;
      }

      await sleep(attempt * 750);
    }

    throw lastError ?? new Error(`TickTick API request failed: ${path}`);
  }
}

function shouldRetry(status: number): boolean {
  return status === 429 || status >= 500;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
