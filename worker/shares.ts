import type { D1Database } from "@cloudflare/workers-types";

export async function readShare(db: D1Database, code: string) {
  return db.prepare("SELECT tank FROM shares WHERE code = ?").bind(code).first<string>("tank");
}

/** Reserve the shortest free prefix. A concurrent writer can win the insert, never overwrite it. */
export async function createShare(db: D1Database, tank: string, digest: string): Promise<string> {
  for (let length = 8; length <= digest.length; length++) {
    const code = digest.slice(0, length);
    const [, read] = await db.batch<{ tank: string }>([
      db.prepare("INSERT OR IGNORE INTO shares (code, tank) VALUES (?, ?)").bind(code, tank),
      db.prepare("SELECT tank FROM shares WHERE code = ?").bind(code),
    ]);
    if (read.results[0]?.tank === tank) return code;
  }
  throw new Error("No unique share code");
}
