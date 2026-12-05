import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Project } from "../../shared-types/src";
export class ProjectStore {
  private db: DatabaseSync;
  constructor(directory: string) {
    mkdirSync(directory, { recursive: true });
    this.db = new DatabaseSync(join(directory, "projects.db"));
    this.db.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS preferences(key TEXT PRIMARY KEY, data TEXT NOT NULL); PRAGMA user_version=1;",
    );
  }
  list(): Project[] {
    return this.db
      .prepare("SELECT data FROM projects ORDER BY updated_at DESC")
      .all()
      .map((row) => JSON.parse(String(row.data)) as Project);
  }
  save(project: Project) {
    project.updatedAt = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO projects VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at,data=excluded.data",
      )
      .run(project.id, project.updatedAt, JSON.stringify(project));
  }
  preference<T>(key: string): T | undefined {
    const row = this.db
      .prepare("SELECT data FROM preferences WHERE key=?")
      .get(key);
    return row ? (JSON.parse(String(row.data)) as T) : undefined;
  }
  setPreference(key: string, value: unknown) {
    this.db
      .prepare(
        "INSERT INTO preferences VALUES(?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
      )
      .run(key, JSON.stringify(value));
  }
  close() {
    this.db.close();
  }
}
