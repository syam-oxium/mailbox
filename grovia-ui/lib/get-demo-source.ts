import { promises as fs } from "fs";
import path from "path";

/** Reads a demo component's raw source so it can be shown in the Code tab. */
export async function getDemoSource(slug: string): Promise<string> {
  try {
    const file = path.join(process.cwd(), "components", "docs", "demos", `${slug}.tsx`);
    return await fs.readFile(file, "utf8");
  } catch {
    return "";
  }
}
