import { supabase } from "../supabase";
import { storage } from "./io";
export type Input = { name: string; read: () => Promise<string> };
export type Row = {
  values: string[];
  note: string;
  review: boolean;
  omit?: boolean;
  original?: string[];
  line?: number;
};
export type Source = {
  name: string;
  page: number;
  image: string;
  text: string;
  rows: Row[];
};
export type Template = {
  name: string;
  kind: "serial" | "custom" | "cleanup";
  fields: string[];
  instructions: string;
};
export type Job = Template & {
  id: string;
  sources: Source[];
  fee: string;
  cost: string;
  tokens: number;
  failures: string[];
};
export type Catalog = {
  jobs: { id: string; name: string }[];
  templates: Template[];
};
export const presets: Template[] = [
  {
    name: "Equipment serials",
    kind: "serial",
    fields: ["Asset tag", "Device", "Serial number"],
    instructions: "",
  },
  {
    name: "Spreadsheet cleanup",
    kind: "cleanup",
    fields: [],
    instructions: "",
  },
  {
    name: "Photo transcription",
    kind: "custom",
    fields: ["Text"],
    instructions: "",
  },
  {
    name: "Product labels",
    kind: "custom",
    fields: ["Manufacturer", "Model", "Part number", "Quantity"],
    instructions: "",
  },
  {
    name: "Custom columns",
    kind: "custom",
    fields: ["Reference", "Description"],
    instructions: "",
  },
];
const base = "https://walkthroughai-studio.onrender.com";
export async function api(
  uid: string,
  path: "access" | "read" | "export" | "v2",
  body?: unknown,
) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session || session.user.id !== uid) throw Error("Sign in again.");
  const abort = new AbortController(),
    timer = setTimeout(() => abort.abort(), 150000);
  try {
    const response = await fetch(base + "/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: abort.signal,
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw Error(detail.error || "Studio is unavailable. Try again shortly.");
    }
    return path === "export" ||
      (path === "v2" && (body as any)?.action === "export")
      ? await response.blob()
      : await response.json();
  } finally {
    clearTimeout(timer);
  }
}
let pending: Promise<unknown> = Promise.resolve();
export function local(uid: string, key: string, value?: string | null) {
  const task = pending.then(() => storage(uid, key, value));
  pending = task.catch(() => undefined);
  return task;
}
export function records(j: Job) {
  const all = j.sources.flatMap((s, si) =>
    s.rows.map((r, ri) => ({
      s,
      si,
      r,
      ri,
      key:
        j.kind === "serial"
          ? r.values[2].trim().toLowerCase()
          : !r.values.some((v) => v.trim())
            ? ""
            : JSON.stringify(
                r.values.map((v) =>
                  v.trim().toLowerCase().replace(/\s+/g, " "),
                ),
              ),
    })),
  );
  const counts = new Map<string, number>();
  for (const x of all)
    if (!x.r.omit && x.key) counts.set(x.key, (counts.get(x.key) || 0) + 1);
  return all.map((x) => ({
    ...x,
    duplicate: (counts.get(x.key) || 0) > 1,
    missing: j.kind === "serial" && !x.key,
  }));
}
export function delivery(j: Job) {
  return {
    kind: j.kind,
    fields: j.fields,
    sources: j.sources
      .map(({ name, page, image, rows }) => ({
        name,
        page,
        image,
        rows: rows
          .filter((r) => !r.omit)
          .map(({ values, review, line }) => ({ values, review, line })),
      }))
      .filter((s) => s.rows.length),
  };
}
