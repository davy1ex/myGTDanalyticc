import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  AppConfig,
  CompletedTaskEvent,
  DailyMetricsObservation,
  OAuthTokens,
  TaskSnapshot,
} from "../../types.js";

const EMPTY_CONFIG: Partial<AppConfig> = {};

export class JsonStorage {
  constructor(private readonly baseDir = "data") {}

  async ensure(): Promise<void> {
    await mkdir(this.snapshotsDir(), { recursive: true });
  }

  async readConfig(): Promise<Partial<AppConfig>> {
    return this.readJson("config.json", EMPTY_CONFIG);
  }

  async writeConfig(config: Partial<AppConfig>): Promise<void> {
    await this.writeJson("config.json", config);
  }

  async readTokens(): Promise<OAuthTokens | undefined> {
    return this.readJson<OAuthTokens | undefined>("tokens.json", undefined);
  }

  async writeTokens(tokens: OAuthTokens): Promise<void> {
    await this.writeJson("tokens.json", tokens);
  }

  async listSnapshots(): Promise<TaskSnapshot[]> {
    await this.ensure();
    const names = await readdir(this.snapshotsDir());
    const snapshots = await Promise.all(
      names
        .filter((name) => name.endsWith(".json"))
        .map((name) =>
          this.readJson<TaskSnapshot>(
            path.join("snapshots", name),
            undefined as never,
          ),
        ),
    );

    return snapshots.sort((left, right) =>
      left.capturedAt.localeCompare(right.capturedAt),
    );
  }

  async writeSnapshot(snapshot: TaskSnapshot): Promise<void> {
    await this.writeJson(path.join("snapshots", `${snapshot.id}.json`), snapshot);
  }

  async listCompletedEvents(): Promise<CompletedTaskEvent[]> {
    return this.readJson("completed-events.json", []);
  }

  async saveCompletedEvents(events: CompletedTaskEvent[]): Promise<void> {
    const unique = new Map<string, CompletedTaskEvent>();
    for (const event of events) {
      unique.set(event.id, event);
    }

    await this.writeJson(
      "completed-events.json",
      Array.from(unique.values()).sort((left, right) =>
        left.completedAt.localeCompare(right.completedAt),
      ),
    );
  }

  async listDailyMetrics(): Promise<DailyMetricsObservation[]> {
    return this.readJson("daily-metrics.json", []);
  }

  async saveDailyMetric(observation: DailyMetricsObservation): Promise<void> {
    const existing = await this.listDailyMetrics();
    const byDate = new Map(existing.map((item) => [item.dateKey, item]));
    byDate.set(observation.dateKey, observation);
    await this.writeJson(
      "daily-metrics.json",
      Array.from(byDate.values()).sort((left, right) =>
        left.dateKey.localeCompare(right.dateKey),
      ),
    );
  }

  private snapshotsDir(): string {
    return path.join(this.baseDir, "snapshots");
  }

  private async readJson<T>(relativePath: string, fallback: T): Promise<T> {
    try {
      const text = await readFile(path.join(this.baseDir, relativePath), "utf8");
      return JSON.parse(text) as T;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return fallback;
      }

      throw error;
    }
  }

  private async writeJson(relativePath: string, value: unknown): Promise<void> {
    await this.ensure();
    await writeFile(
      path.join(this.baseDir, relativePath),
      `${JSON.stringify(value, null, 2)}\n`,
      "utf8",
    );
  }
}
