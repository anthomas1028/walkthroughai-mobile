import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  Platform,
  KeyboardAvoidingView,
  useWindowDimensions,
  ActivityIndicator,
} from "react-native";
import { fromByteArray } from "base64-js";
import { pickPhotoZip } from "../lib/studio/pickZip";
import { extractZipPhoto, listZipPhotos } from "../lib/zip-photos";
import { api, local, type Input } from "../lib/studio/model";
import { select, share } from "../lib/studio/io";
import { Alert } from "../lib/alerts";
import { ZoomableSource } from "./ZoomableSource";
import { Disclosure } from "./StudioProjects";
import { Button as B, Field as F, s } from "./StudioControls";
import {
  planningPrompt,
  parsePlan,
  type Job,
  type Plan,
  type Row,
  type Run,
  type Photo,
  plan,
  create,
  validate,
  split,
  suggest,
  active,
  cost,
  remaining,
  groups,
  checks,
  merge,
  snapshot,
  nextVersion,
  reserve,
  approve,
  integrate,
  used,
  id,
} from "../lib/studio/project";
type Card = {
  id: string;
  title: string;
  archived?: boolean;
  edited: string;
  count: number;
  status: string;
};
const msg = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again.";
const money = (v: number) => "$" + v.toFixed(4);
const confirm = (title: string, body: string, fn: () => void) =>
  Alert.alert(title, body, [
    { text: "Cancel", style: "cancel" },
    { text: "Continue", onPress: fn },
  ]);
const tag = {
  color: "#006D65",
  fontWeight: "800" as const,
  letterSpacing: 1.3,
  fontSize: 13,
};
const txt = (t: string) => <Text style={s.text}>{t}</Text>;
const heading = (t: string) => <Text style={s.h}>{t}</Text>;
const file = (p: Photo) =>
  p.name + (/\.pdf$/i.test(p.name) ? " · p. " + p.page : "");
function Picture({
  uid,
  k,
  small = false,
}: {
  uid: string;
  k: string;
  small?: boolean;
}) {
  const [uri, set] = useState("");
  useEffect(() => {
    let yes = true;
    set("");
    local(uid, "pic_" + k)
      .then((v) => {
        if (yes) set(v ? "data:image/jpeg;base64," + v : "missing");
      })
      .catch(() => set("missing"));
    return () => {
      yes = false;
    };
  }, [uid, k]);
  if (!uri) return <ActivityIndicator />;
  if (uri === "missing") return txt("Photo missing on this device");
  return small ? (
    <Image
      source={{ uri }}
      style={{ width: 79, height: 74, borderRadius: 6 }}
    />
  ) : (
    <View
      style={{
        height: 340,
        backgroundColor: "#142F49",
        borderRadius: 12,
        overflow: "hidden",
      }}
    >
      <ZoomableSource key={k} uri={uri} />
    </View>
  );
}
function EditPlan({
  value,
  save,
  close,
}: {
  value: Plan;
  save: (p: Plan) => void;
  close: () => void;
}) {
  const [a, set] = useState({
    brief: value.brief,
    rules: value.rules,
    fields: value.fields.join(", "),
    required: value.required.join(", "),
    numbers: value.numbers.join(", "),
    keys: value.keys.join(", "),
  });
  const [err, error] = useState("");
  const [reply, setReply] = useState("");
  return (
    <View style={s.card}>
      {heading("Reading instructions")}
      <F
        label="Client brief"
        value={a.brief}
        on={(brief) => set({ ...a, brief })}
        multi
      />
      <B
        title="Suggest columns from brief"
        on={() => {
          const p = suggest(a.brief);
          set({
            ...a,
            rules: p.rules,
            fields: p.fields.join(", "),
            required: p.required.join(", "),
            numbers: p.numbers.join(", "),
            keys: p.keys.join(", "),
          });
        }}
      />
      <Disclosure label="Plan this job with ChatGPT Pro">
        {txt(
          "Copy the prompt into your ChatGPT conversation. Attach sample photos there only if the client allows it. Paste the reply below, check the proposed columns, then save. Nothing is sent automatically.",
        )}
        <Text selectable style={s.text}>
          {planningPrompt({
            brief: a.brief,
            fields: split(a.fields),
            required: split(a.required),
            numbers: split(a.numbers),
            keys: split(a.keys),
            rules: a.rules,
          })}
        </Text>
        <F label="ChatGPT reply" value={reply} on={setReply} multi />
        <B
          title="Preview proposed instructions"
          disabled={!reply.trim()}
          on={() => {
            try {
              const p = parsePlan(reply, a.brief);
              set({
                brief: p.brief,
                fields: p.fields.join(", "),
                required: p.required.join(", "),
                numbers: p.numbers.join(", "),
                keys: p.keys.join(", "),
                rules: p.rules,
              });
              setReply("");
              error("");
            } catch (e) {
              error(msg(e));
            }
          }}
        />
      </Disclosure>
      {(["fields", "required", "numbers", "keys", "rules"] as const).map(
        (k) => (
          <F
            key={k}
            label={
              {
                fields: "Columns in delivery order, separated by commas",
                required: "Flag when missing",
                numbers: "Numeric columns only",
                keys: "Match duplicates using these columns",
                rules: "How to read each item",
              }[k]
            }
            value={a[k]}
            on={(v) => set({ ...a, [k]: v })}
            multi
          />
        ),
      )}
      {txt(
        "Use the exact column names in each list. Leave numeric empty to keep everything as text. Brief and rules guide Gemini. Standard OCR matches common printed headings only.",
      )}
      {!!err && <Text style={s.warning}>{err}</Text>}
      <B
        primary
        title="Save instructions"
        on={() => {
          try {
            const p = {
              ...a,
              fields: split(a.fields),
              required: split(a.required),
              numbers: split(a.numbers),
              keys: split(a.keys),
            };
            validate(p);
            save(p);
          } catch (e) {
            error(msg(e));
          }
        }}
      />
      <B title="Cancel" on={close} />
    </View>
  );
}
export function StudioDesk({
  uid,
  legacy,
}: {
  uid: string;
  legacy: () => void;
}) {
  const wide = useWindowDimensions().width >= 840;
  const [catalog, list] = useState<Card[]>([]),
    [ready, setReady] = useState(false),
    [arch, archive] = useState(false),
    [creating, start] = useState(false),
    [title, name] = useState(""),
    [brief, describe] = useState(""),
    [templates, templatesSet] = useState<{ title: string; p: Plan }[]>([]);
  const [job, set] = useState<Job>(),
    [caps, config] = useState<any>(),
    [err, error] = useState(""),
    [busy, status] = useState(""),
    [note, notice] = useState(""),
    [editing, edit] = useState(false),
    [tab, show] = useState(0),
    [pos, go] = useState(0),
    [view, see] = useState(0),
    [query, search] = useState(""),
    [issuesOnly, filter] = useState(false),
    [offset, page] = useState(0),
    [sourcePage, sp] = useState(0),
    [other, pair] = useState(""),
    [templateName, tn] = useState(""),
    [paste, put] = useState("");
  const ref = useRef<Job | undefined>(undefined),
    cards = useRef<Card[]>([]),
    locked = useRef(false),
    alive = useRef(true),
    stop = useRef(false),
    scroll = useRef<ScrollView>(null),
    failedSave = useRef(false);
  const call = (action: string, data: any = {}) =>
    api(uid, "v2", { ...data, action });
  const top = () => scroll.current?.scrollTo({ y: 0, animated: false });
  const change = (n: number) => {
    show(n);
    top();
    notice("");
    error("");
  };
  const reset = () => {
    go(0);
    see(0);
    page(0);
    sp(0);
    filter(false);
    search("");
    pair("");
    edit(false);
    put("");
  };
  const opened = (j?: Job) => {
    ref.current = j;
    set(j);
    reset();
    start(false);
    failedSave.current = false;
    change(j?.rows.length ? 2 : 0);
  };
  const run = async (label: string, fn: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    stop.current = false;
    status(label);
    error("");
    notice("");
    try {
      await fn();
    } catch (e) {
      error(msg(e));
      top();
    } finally {
      locked.current = false;
      status("");
    }
  };
  const persist = async (j: Job) => {
    j = { ...j, edited: new Date().toISOString() };
    ref.current = j;
    set(j);
    const item = {
      id: j.id,
      title: j.title,
      edited: j.edited,
      archived: j.archived,
      count: j.photos.length,
      status: j.runs.some(active)
        ? "Processing"
        : j.approved
          ? "Review and deliver"
          : j.rows.length
            ? "Check sample"
            : "Setup",
    };
    const next = [item, ...cards.current.filter((c) => c.id !== j.id)];
    cards.current = next;
    list(next);
    const a = local(uid, "job_" + j.id, JSON.stringify(j)),
      b = local(uid, "projects2", JSON.stringify(next));
    try {
      await Promise.all([a, b]);
      failedSave.current = false;
    } catch (e) {
      failedSave.current = true;
      throw Error(
        "Local save failed. Keep this page open, free space and retry saving.",
      );
    }
  };
  const patch = (p: Partial<Job>) => {
    if (ref.current)
      void persist({ ...ref.current, ...p }).catch((e) => error(msg(e)));
  };
  const read = async (k: string) => {
    const v = await local(uid, "pic_" + k);
    if (!v) throw Error("A source image is missing on this device.");
    return v;
  };
  const refresh = async () => {
    const a = await api(uid, "access");
    if (!(a.version >= 2))
      throw Error("The upgraded Studio service is not available yet.");
    config(a);
    return a;
  };
  useEffect(() => {
    alive.current = true;
    Promise.all([local(uid, "projects2"), local(uid, "plans2")])
      .then(([a, b]) => {
        cards.current = JSON.parse(a || "[]");
        list(cards.current);
        templatesSet(JSON.parse(b || "[]"));
        setReady(true);
      })
      .catch((e) => error(msg(e)));
    refresh().catch((e) => error(msg(e)));
    return () => {
      alive.current = false;
      stop.current = true;
    };
  }, [uid]);
  const poll = async (cancel = false) => {
    let j = ref.current;
    if (!j || failedSave.current) return;
    const runs = j.runs.filter(active).slice(0, cancel ? 500 : 8);
    if (!runs.length) return;
    const { states } = await call(cancel ? "cancel" : "status", {
      ids: runs.map((t) => t.id),
    });
    let next = ref.current;
    if (!next || next.id !== j.id) return;
    const done: string[] = [];
    for (const t of runs) {
      const a = states[t.id];
      if (!a) continue;
      if (a.state === "done") {
        try {
          next = integrate(next, t, a.result);
          done.push(t.id);
          if (t.planning)
            notice(
              "Proposed columns are ready. Check the reading instructions before running the sample.",
            );
          continue;
        } catch (e) {
          a.state = "failed";
          a.error = msg(e);
        }
      }
      if (a.state === "cancelled") done.push(t.id);
      next = {
        ...next,
        runs: next.runs.map((r) =>
          r.id !== t.id
            ? r
            : {
                ...r,
                state: a.state,
                usd: a.state === "cancelled" ? 0 : r.usd,
                info:
                  a.error ||
                  (a.state === "expired"
                    ? "Result unavailable. Verify usage before retrying."
                    : ""),
              },
        ),
      };
    }
    if (JSON.stringify(next.runs) !== JSON.stringify(ref.current!.runs))
      await persist(next);
    if (done.length) await call("forget", { ids: done }).catch(() => {});
  };
  const polling = useRef(false);
  useEffect(() => {
    const timer = setInterval(() => {
      if (locked.current || polling.current || !ref.current?.runs.some(active))
        return;
      polling.current = true;
      poll()
        .catch((e) => error("Progress check failed. " + msg(e)))
        .finally(() => (polling.current = false));
    }, 3000);
    return () => clearInterval(timer);
  }, [uid]);
  async function add(mode: string) {
    const j = ref.current!;
    let inputs: Input[] = [],
      close = () => {};
    try {
      if (mode === "zip") {
        const z = await pickPhotoZip();
        if (!z) return;
        close = () => z.close();
        const { photos, ignored } = await listZipPhotos(z.source);
        if (!photos.length) throw Error("The ZIP has no supported photos.");
        notice(ignored + " non-photo entries skipped.");
        inputs = photos.map((p) => ({
          name: p.name,
          read: async () => {
            if (p.size > 12582912) throw Error("Photo exceeds 12 MB.");
            const buffer = new Uint8Array(p.size);
            let n = 0;
            await extractZipPhoto(z.source, p, (b) => {
              buffer.set(b, n);
              n += b.length;
            });
            return fromByteArray(buffer);
          },
        }));
      } else inputs = await select(mode, false);
      if (!inputs.length) return;
      let todo = inputs.map((f, i) => "Import " + (i + 1) + " · " + f.name),
        prior = j.failures;
      await persist({ ...j, failures: [...prior, ...todo] });
      for (const [i, f] of inputs.entries()) {
        if (!alive.current || stop.current) break;
        let n = 0,
          pages = 1;
        try {
          const data = await f.read();
          do {
            if (!alive.current || stop.current) break;
            if (ref.current!.photos.length >= 500)
              throw Error("500 sources reached. Split the project.");
            status(
              "Preparing " +
                (i + 1) +
                " of " +
                inputs.length +
                " · " +
                f.name +
                " · page " +
                (n + 1),
            );
            const r = await call("prepare", { name: f.name, data, page: n });
            if (!r.image)
              throw Error("Use the template button for a spreadsheet.");
            pages = r.pages;
            const k = id();
            await local(uid, "pic_" + k, r.image);
            const curr = ref.current!;
            n++;
            todo[0] = f.name + " · resume from page " + (n + 1);
            await persist({
              ...curr,
              photos: [
                ...curr.photos,
                { id: k, name: f.name, page: n, text: r.text },
              ],
              sample:
                !curr.approved && !curr.rows.length && curr.sample.length < 5
                  ? [...curr.sample, k]
                  : curr.sample,
              failures: [...prior, ...todo.slice(n === pages ? 1 : 0)],
            });
          } while (n < pages);
          if (n < pages) break;
        } catch (e) {
          if (failedSave.current) throw e;
          prior = [...prior, f.name + " · page " + (n + 1) + " · " + msg(e)];
        }
        todo.shift();
        await persist({ ...ref.current!, failures: [...prior, ...todo] });
      }
      if (alive.current) {
        change(1);
        notice(
          "Saved " +
            (ref.current!.photos.length - j.photos.length) +
            " new views on this device.",
        );
      }
    } finally {
      close();
    }
  }
  async function submit(planning = false) {
    const j = ref.current!;
    if (failedSave.current)
      throw Error("Retry the local save before processing.");
    validate(j);
    if (j.runs.some(active)) throw Error("Wait for the current reads.");
    const paid = planning || j.gemini;
    if (paid && !caps?.gemini)
      throw Error("Connect Gemini and refresh its status first.");
    const batches = planning ? [j.sample] : groups(remaining(j));
    if (!batches.length || !batches[0].length)
      throw Error("Choose sample images first.");
    if (
      !planning &&
      !j.approved &&
      j.sample.length !== Math.min(5, j.photos.filter((p) => !p.skip).length)
    )
      throw Error(
        "Select five representative views, or all views for a smaller project.",
      );
    if (paid) reserve(j, batches.length, caps.reserve);
    for (const [i, ids] of batches.entries()) {
      if (stop.current || !alive.current) break;
      status(
        "Sending group " +
          (i + 1) +
          " of " +
          batches.length +
          ". Keep Studio open until queued.",
      );
      const photos = [];
      for (const k of ids) {
        photos.push({
          id: k,
          image: await read(k),
          text: paid ? "" : j.photos.find((p) => p.id === k)?.text || "",
        });
      }
      const t: Run = {
        id: id(),
        ids,
        planning,
        paid,
        state: "sending",
        usd: paid ? caps.reserve : 0,
        version: j.version,
        started: new Date().toISOString(),
      };
      await persist({ ...ref.current!, runs: [...ref.current!.runs, t] });
      await call("submit", {
        ...plan(j),
        id: t.id,
        photos,
        planning,
        gemini: paid,
        allowed: j.allowed,
        reserve: t.usd,
      });
      await persist({
        ...ref.current!,
        runs: ref.current!.runs.map((r) =>
          r.id === t.id ? { ...r, state: "queued" } : r,
        ),
      });
    }
    change(planning ? 0 : 2);
    notice(
      "Return to this project within two hours to collect results. Completed rows save on this device.",
    );
  }
  async function deliver(flat: boolean) {
    const j = ref.current!,
      issues = checks(j),
      key = id();
    const rows = j.rows.flatMap((r, i) =>
      r.omit
        ? []
        : [
            {
              sources: r.sources,
              values: r.values,
              reviewed: r.reviewed,
              question: r.question,
              issues: issues[i],
            },
          ],
    );
    const included = new Set(rows.flatMap((r) => r.sources));
    const photos = j.photos
      .filter((p) => included.has(p.id))
      .map(({ id, name, page }) => ({ id, name, page }));
    try {
      if (!flat)
        for (const [i, p] of photos.entries()) {
          if (stop.current || !alive.current) return;
          status("Embedding photo " + (i + 1) + " of " + photos.length);
          await call("stage", {
            id: key,
            source: p.id,
            image: await read(p.id),
          });
        }
      const blob = await call("export", {
        id: key,
        fields: j.fields,
        required: j.required,
        numbers: j.numbers,
        keys: j.keys,
        title: j.title,
        photos,
        rows,
        flat,
      });
      await share(
        blob,
        (j.title.replace(/[^a-z0-9 _-]/gi, "").slice(0, 47) || "Project") +
          (flat ? " - Sheets" : " - Register") +
          ".xlsx",
      );
    } finally {
      if (!flat) await call("discard", { id: key }).catch(() => {});
    }
  }

  const j = job;
  function home() {
    if (!ready) return <ActivityIndicator />;
    if (creating)
      return (
        <View style={s.card}>
          {heading("What does the client need?")}
          <F
            label="Project name"
            value={title}
            on={name}
            placeholder="West warehouse inventory"
          />
          <F
            label="Paste the job description or summarize the result"
            value={brief}
            on={describe}
            multi
            placeholder="One row per bin. Capture supplier SKU, part number and count. Link each photo."
          />
          {txt(
            "Leave out private pricing and contact details. You can change the suggested columns or use a client template.",
          )}
          <B
            title="Set up project"
            primary
            disabled={!title.trim() || !brief.trim()}
            on={() =>
              run("Saving…", async () => {
                const v = create(title.trim(), brief.trim());
                await persist(v);
                opened(v);
                name("");
                describe("");
              })
            }
          />
          {templates.map((t, i) => (
            <B
              key={i}
              title={"Use " + t.title}
              disabled={!title.trim()}
              on={() =>
                run("Saving…", async () => {
                  const v = {
                    ...create(title.trim(), brief),
                    ...t.p,
                    brief: brief.trim(),
                  };
                  await persist(v);
                  opened(v);
                })
              }
            />
          ))}
          <B title="Cancel" on={() => start(false)} />
        </View>
      );
    return (
      <>
        <B primary title="New photo or PDF project" on={() => start(true)} />
        <B title="Spreadsheet cleanup and earlier projects" on={legacy} />
        <View style={s.row}>
          {heading(arch ? "Archived projects" : "Recent projects")}
          <B
            title={arch ? "Show active" : "Archive"}
            on={() => archive(!arch)}
          />
        </View>
        {!catalog.some((c) => !!c.archived === arch) &&
          txt(
            arch
              ? "No archived projects."
              : "Start with a client brief, then check a sample before reading the full batch.",
          )}
        {catalog
          .filter((c) => !!c.archived === arch)
          .map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              style={s.card}
              onPress={() =>
                run("Opening…", async () => {
                  const raw = await local(uid, "job_" + c.id);
                  if (!raw) throw Error("Draft unavailable on this device.");
                  opened(JSON.parse(raw));
                })
              }
            >
              {heading(c.title)}
              {txt(
                c.status +
                  "   ·   " +
                  c.count +
                  " views   ·   " +
                  new Date(c.edited).toLocaleDateString(),
              )}
            </Pressable>
          ))}
        {txt(
          "Private to this account. Drafts and photos stay in this browser or on this device. Export before clearing local data. Processing uses temporary server copies.",
        )}
      </>
    );
  }
  function project(j: Job) {
    const running = j.runs.filter(active),
      pending = remaining(j),
      mapped = used(j),
      flags = checks(j),
      paid = j.gemini,
      price = caps?.reserve || 0.03;
    const filled = j.rows.reduce(
      (n, r) => n + (r.omit ? 0 : r.values.filter((v) => v.trim()).length),
      0,
    );
    const excluded = j.rows.filter((r) => r.omit).length,
      open = j.rows.filter(
        (r, i) => !r.omit && (!r.reviewed || r.question || flags[i].length),
      ).length;
    const picked = j.photos.filter((p) => !p.skip),
      unread = picked.filter((p) => !mapped.has(p.id)),
      nameOf = (k: string) => file(j.photos.find((p) => p.id === k)!);
    const revise = (p: Plan, g: boolean) => {
      const save = () => {
        patch(
          j.rows.length
            ? nextVersion(j, p, g)
            : { ...p, gemini: g, approved: false },
        );
        reset();
        change(0);
      };
      if (j.rows.length)
        confirm(
          "Start a revised sample?",
          "Current rows and edits move to local history. The latest five snapshots are retained. Reads are billed again only if you run Gemini.",
          save,
        );
      else save();
    };
    const undo = () => {
      const h = j.history[j.history.length - 1];
      if (!h) return;
      patch({
        ...h.plan,
        rows: h.rows,
        version: Math.max(j.version, h.version) + 1,
        approved: h.approved,
        sample: h.sample,
        gemini: h.gemini,
        history: j.history.slice(0, -1),
        photos: j.photos.map((p) => ({
          ...p,
          skip:
            h.sample.includes(p.id) ||
            h.rows.some((r) => r.sources.includes(p.id))
              ? false
              : p.skip,
        })),
      });
      reset();
      change(2);
    };
    const planForm = (
      <>
        <View style={s.card}>
          <Text style={tag}>PROJECT BRIEF / VERSION {j.version}</Text>
          {txt(j.brief || "Using saved instructions")}
          <B
            primary
            title={
              j.photos.length
                ? "Choose sample or read photos"
                : "Add photos or PDFs"
            }
            on={() => change(1)}
          />
          {heading("Spreadsheet columns")}
          {txt(j.fields.join("   ·   "))}
          {txt(j.rules)}
          <B
            title="Edit instructions or plan with ChatGPT"
            on={() => edit(true)}
          />
          {!j.rows.length && (
            <B
              title="Use headers from Excel or CSV"
              on={() =>
                run("Reading template…", async () => {
                  const files = await select("file", true);
                  if (!files.length) return;
                  const f = files[0];
                  const r = await call("prepare", {
                    name: f.name,
                    data: await f.read(),
                  });
                  if (!r.fields)
                    throw Error(
                      "Choose an XLSX or CSV with headings in the first row.",
                    );
                  patch({
                    fields: r.fields,
                    keys: [],
                    numbers: [],
                    required: [],
                  });
                  notice(
                    "Headers imported from the first sheet. Set numeric, required and matching columns.",
                  );
                  edit(true);
                })
              }
            />
          )}
          <Disclosure label="Save these rules for repeat jobs">
            <F label="Template name" value={templateName} on={tn} />
            {txt(
              "This saves headings and rules on this device. Remove client details from rules first. The brief and images stay out.",
            )}
            <B
              title="Save template"
              disabled={!templateName.trim()}
              on={() =>
                run("Saving…", async () => {
                  const a = [
                    ...templates.filter((t) => t.title !== templateName.trim()),
                    {
                      title: templateName.trim(),
                      p: { ...plan(j), brief: "" },
                    },
                  ];
                  await local(uid, "plans2", JSON.stringify(a));
                  templatesSet(a);
                  notice("Template saved.");
                })
              }
            />
          </Disclosure>
        </View>
        <View style={s.card}>
          {heading("How to read the photos")}
          <Text style={tag}>
            {paid
              ? "GEMINI   /   PROJECT RULES"
              : "STANDARD   /   NO MODEL CHARGE"}
          </Text>
          {txt(
            paid
              ? "Gemini receives the brief, rules and selected images. Search and external lookups are off. Check identifiers against the labels."
              : "Standard OCR reads printed text and common field names. It cannot follow the brief, interpret most handwriting or combine views automatically. You can correct rows or paste a reviewed table.",
          )}
          {txt(
            caps?.gemini
              ? "Gemini 3.1 Flash-Lite is configured. The sample verifies access."
              : "Gemini is unavailable. Check the Studio connection and refresh.",
          )}
          <B
            title="Check Gemini connection"
            on={() =>
              run("Checking Google access without client files…", async () => {
                const a = await refresh();
                if (!a.gemini)
                  throw Error(
                    "Studio needs its Google service account. Add the full JSON to STUDIO_GOOGLE_JSON on the Studio service in Render, then save and deploy.",
                  );
                await call("connection");
                notice(
                  "Google accepted the connection check. No client files were sent. Run the sample to verify image reading.",
                );
                top();
              })
            }
          />
          <F
            label="Project model allowance in USD"
            value={j.limit}
            on={(limit) => patch({ limit })}
            money
          />
          {txt(
            "Estimated list price before credits. Each request reserves " +
              money(price) +
              " until usage returns. Failed or lost reads retain that allowance. Google may bill beyond available credits.",
          )}
          <B
            title={
              j.allowed
                ? "Permission confirmed · revoke"
                : "Confirm permission for Gemini"
            }
            on={() =>
              j.allowed
                ? patch({ allowed: false })
                : confirm(
                    "Allow Gemini for this project?",
                    "Confirm the client allows Google processing of this brief and these files. Google may charge the billing project. Studio will only send files when you request planning or reading.",
                    () => patch({ allowed: true }),
                  )
            }
          />
          <B
            title={
              paid ? "Switch to standard OCR" : "Use Gemini for this project"
            }
            disabled={!paid && (!caps?.gemini || !j.allowed)}
            on={() => revise(plan(j), !paid)}
          />
          {!j.rows.length && (
            <B
              title="Let Gemini propose rules from the sample"
              disabled={!caps?.gemini || !j.allowed || !j.sample.length}
              on={() =>
                confirm(
                  "Generate a plan?",
                  "This sends the brief, headings and selected views to Gemini once. Review its proposal before starting extraction.",
                  () => run("Planning…", () => submit(true)),
                )
              }
            />
          )}
        </View>

        <Disclosure label="Project history and storage">
          {j.runs.map((t) => (
            <Text key={t.id} style={s.text}>
              {new Date(t.started).toLocaleString()} · v{t.version} ·{" "}
              {t.planning ? "Plan" : t.paid ? "Gemini" : "Standard"} ·{" "}
              {t.ids.length} views · {t.state} · {money(t.usd)}{" "}
              {t.usage
                ? "(" + t.usage.input + " in / " + t.usage.output + " out)"
                : t.paid
                  ? "reserved"
                  : ""}{" "}
              {t.info}
            </Text>
          ))}
          {!!j.history.length && (
            <B
              title="Restore previous row snapshot"
              on={() =>
                confirm(
                  "Restore the previous snapshot?",
                  "This replaces current rows and rules. Costs and source images remain.",
                  undo,
                )
              }
            />
          )}
          <B
            title={
              j.archived ? "Restore to active projects" : "Archive this project"
            }
            on={() =>
              run("Saving…", async () => {
                await persist({ ...j, archived: !j.archived });
                opened();
              })
            }
          />
          <B
            danger
            title="Delete this local project"
            on={() =>
              confirm(
                "Delete this project and its photos?",
                "This cannot be undone. Save your exports first.",
                () =>
                  run("Removing…", async () => {
                    for (const p of j.photos)
                      await local(uid, "pic_" + p.id, null);
                    await local(uid, "job_" + j.id, null);
                    cards.current = cards.current.filter((x) => x.id !== j.id);
                    await local(
                      uid,
                      "projects2",
                      JSON.stringify(cards.current),
                    );
                    list(cards.current);
                    opened();
                  }),
              )
            }
          />
        </Disclosure>
      </>
    );
    const intake = (
      <>
        <View style={s.card}>
          {heading("Add source files")}
          <View style={s.row}>
            {[
              ["photos", "Photos"],
              ["file", "Files or PDF"],
              ["zip", "Photo ZIP"],
              ["camera", "Camera"],
            ].map(([k, t]) => (
              <B key={k} title={t} on={() => run("Opening…", () => add(k))} />
            ))}
          </View>
          {txt(
            "Up to 500 views, 12 MB per image or PDF. Each page counts as a view. Keep Studio open while files are prepared. Photos are resized and saved here.",
          )}
          {!!j.failures.length && (
            <>
              <Text style={s.warning}>{j.failures.join("\n")}</Text>
              <B
                title="Acknowledge missing files"
                on={() =>
                  confirm(
                    "Accounted for each missing file?",
                    "Reimport missing files first or explicitly accept their exclusion.",
                    () => patch({ failures: [] }),
                  )
                }
              />
            </>
          )}
        </View>
        <View style={s.card}>
          {heading(j.approved ? "Remaining batch" : "Choose the trial photos")}
          {!paid &&
            !j.approved &&
            txt(
              "Standard OCR only matches printed headings. To follow this project's instructions or combine views, choose Gemini under Brief before running the sample.",
            )}
          {txt(
            j.approved
              ? pending.length +
                  " views still need a read. Approved results will be reused."
              : "Select five views, or all for a smaller job. Include a difficult label and related angles. Gemini sees up to five together in selection order.",
          )}
          {!j.approved &&
            txt(
              "Sample " +
                j.sample.length +
                " / " +
                Math.min(5, picked.length) +
                "    " +
                j.sample.map(nameOf).join(" · "),
            )}
          {txt(
            (paid ? "Gemini" : "Standard OCR") +
              "   ·   " +
              groups(pending).length +
              " groups   ·   " +
              money(paid ? groups(pending).length * price : 0) +
              " maximum reservation",
          )}
          <B
            primary
            title={j.approved ? "Read remaining photos" : "Run sample"}
            disabled={
              !pending.length ||
              (!j.approved && j.sample.length !== Math.min(5, picked.length)) ||
              (paid && (!caps?.gemini || !j.allowed))
            }
            on={() => run("Starting…", () => submit())}
          />
          {!j.approved && !j.rows.length && (
            <B
              title="Clear sample selection"
              on={() => patch({ sample: [] })}
            />
          )}
          {j.rows.length > 0 && (
            <B title="Inspect spreadsheet preview" on={() => change(2)} />
          )}
          <B
            title="Reading settings and Gemini planning"
            on={() => change(0)}
          />
        </View>
        {j.photos.slice(sourcePage, sourcePage + 10).map((p) => (
          <View key={p.id} style={s.card}>
            <View style={s.row}>
              <Picture uid={uid} k={p.id} small />
              <View style={{ flex: 1 }}>
                {heading(file(p))}
                {txt(
                  mapped.has(p.id)
                    ? "Read"
                    : p.skip
                      ? "Excluded"
                      : j.sample.includes(p.id)
                        ? "Sample " + (j.sample.indexOf(p.id) + 1)
                        : "Waiting",
                )}
              </View>
            </View>
            {!mapped.has(p.id) && (
              <View style={s.row}>
                {!j.approved && !p.skip && (
                  <B
                    title={
                      j.sample.includes(p.id)
                        ? "Remove from sample"
                        : "Add to sample"
                    }
                    disabled={!j.sample.includes(p.id) && j.sample.length >= 5}
                    on={() =>
                      patch({
                        sample: j.sample.includes(p.id)
                          ? j.sample.filter((k) => k !== p.id)
                          : [...j.sample, p.id],
                      })
                    }
                  />
                )}
                <B
                  title={p.skip ? "Restore" : "Exclude"}
                  on={() =>
                    patch({
                      photos: j.photos.map((v) =>
                        v.id === p.id ? { ...v, skip: !p.skip } : v,
                      ),
                      sample: j.sample.filter((k) => k !== p.id),
                    })
                  }
                />
              </View>
            )}
          </View>
        ))}
        {j.photos.length > 10 && (
          <View style={s.row}>
            <B
              title="Previous photos"
              disabled={!sourcePage}
              on={() => {
                sp(sourcePage - 10);
                top();
              }}
            />
            <B
              title="More photos"
              disabled={sourcePage + 10 >= j.photos.length}
              on={() => {
                sp(sourcePage + 10);
                top();
              }}
            />
          </View>
        )}
      </>
    );

    const r = j.rows[pos],
      photo = r?.sources[Math.min(view, r.sources.length - 1)];
    const issue = (i: number) =>
      !j.rows[i].omit &&
      (!j.rows[i].reviewed || !!j.rows[i].question || flags[i].length > 0);
    const indices = j.rows
      .map((_, i) => i)
      .filter(
        (i) =>
          (!issuesOnly || issue(i)) &&
          [
            ...j.rows[i].values,
            ...j.rows[i].sources.map(nameOf),
            j.rows[i].question,
          ]
            .join(" ")
            .toLowerCase()
            .includes(query.toLowerCase()),
      );
    const move = (i: number) => {
      go(i);
      see(0);
      pair("");
    };
    function update(diff: Partial<Row>) {
      const curr = ref.current!;
      patch({
        rows: curr.rows.map((v) =>
          v.id === r.id ? { ...v, reviewed: false, ...diff } : v,
        ),
      });
    }
    const review = (
      <>
        {!j.rows.length ? (
          <View style={s.card}>
            {heading("No rows yet")}
            {txt(
              "Add source photos and run the trial to preview your spreadsheet.",
            )}
            <B title="Choose photos" on={() => change(1)} />
          </View>
        ) : (
          <>
            <View style={s.card}>
              {heading(
                j.approved
                  ? "Inventory review"
                  : "Check the sample before approving",
              )}
              {txt(
                j.rows.length -
                  excluded +
                  " included   ·   " +
                  open +
                  " to check   ·   " +
                  excluded +
                  " excluded",
              )}
              {txt(
                filled +
                  " of " +
                  (j.rows.length - excluded) * j.fields.length +
                  " included cells filled. Check the values against the photos.",
              )}
              {!filled && (
                <Text style={s.warning}>
                  No values were recovered. Change the instructions, switch
                  readers or enter the visible values below before approving.
                </Text>
              )}
              <F
                label="Search records or filenames"
                value={query}
                on={(v) => {
                  search(v);
                  page(0);
                }}
              />
              <View style={s.row}>
                <B
                  title={issuesOnly ? "Show all rows" : "Only issues"}
                  on={() => {
                    filter(!issuesOnly);
                    page(0);
                  }}
                />
                {txt("Select a row below to edit.")}
              </View>
              <ScrollView horizontal>
                <View>
                  {[-1, ...indices.slice(offset, offset + 8)].map((i) => (
                    <Pressable
                      key={i}
                      disabled={i < 0}
                      onPress={() => move(i)}
                      style={{
                        flexDirection: "row",
                        backgroundColor:
                          i < 0
                            ? "#183851"
                            : i === pos
                              ? "#D5EAFF"
                              : i % 2
                                ? "#F0F5F8"
                                : "white",
                      }}
                    >
                      {(i < 0
                        ? ["Row", "Review", ...j.fields]
                        : [
                            String(i + 1),
                            j.rows[i].omit
                              ? "Excluded"
                              : issue(i)
                                ? "Check"
                                : "Reviewed",
                            ...j.rows[i].values,
                          ]
                      ).map((v, k) => (
                        <Text
                          key={k}
                          numberOfLines={3}
                          style={{
                            width: k === 0 ? 50 : k === 1 ? 96 : 145,
                            minHeight: 44,
                            padding: 9,
                            color: i < 0 ? "white" : "#14354F",
                            fontWeight: i < 0 ? "700" : "400",
                          }}
                        >
                          {v || "—"}
                        </Text>
                      ))}
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
              {indices.length > 8 && (
                <View style={s.row}>
                  <B
                    title="Previous rows"
                    disabled={!offset}
                    on={() => page(offset - 8)}
                  />
                  <B
                    title="More rows"
                    disabled={offset + 8 >= indices.length}
                    on={() => page(offset + 8)}
                  />
                </View>
              )}
              {!j.approved ? (
                <B
                  primary
                  disabled={!filled}
                  title={
                    unread.length
                      ? "Approve sample and unlock remaining photos"
                      : "Approve sample"
                  }
                  on={() =>
                    run("Saving approval…", async () => {
                      await persist(approve(j));
                      change(unread.length ? 1 : 3);
                    })
                  }
                />
              ) : (
                <B
                  primary
                  title={
                    pending.length
                      ? "Continue remaining batch"
                      : "Prepare delivery"
                  }
                  on={() => change(pending.length ? 1 : 3)}
                />
              )}
              {!j.approved && (
                <B
                  title="Revise instructions or rerun sample"
                  on={() => edit(true)}
                />
              )}
            </View>
            {r && (
              <View style={s.card}>
                {heading(
                  "Row " +
                    (pos + 1) +
                    " of " +
                    j.rows.length +
                    (r.omit ? "   /   Excluded" : ""),
                )}
                <View style={s.row}>
                  <B
                    title="Previous"
                    disabled={!pos}
                    on={() => move(pos - 1)}
                  />
                  <B
                    title="Next"
                    disabled={pos + 1 === j.rows.length}
                    on={() => move(pos + 1)}
                  />
                  <B
                    title="Next issue"
                    disabled={!open}
                    on={() => {
                      for (let k = 1; k <= j.rows.length; k++) {
                        let n = (pos + k) % j.rows.length;
                        if (issue(n)) {
                          move(n);
                          break;
                        }
                      }
                    }}
                  />
                </View>
                <View
                  style={{ flexDirection: wide ? "row" : "column", gap: 15 }}
                >
                  <View
                    style={{ flex: wide ? 1 : undefined, gap: 9, minWidth: 0 }}
                  >
                    {txt(nameOf(photo))}
                    <Picture uid={uid} k={photo} />
                    {r.sources.length > 1 && (
                      <View style={s.row}>
                        {r.sources.map((k, n) => (
                          <B
                            key={k}
                            primary={k === photo}
                            title={"View " + (n + 1)}
                            on={() => see(n)}
                          />
                        ))}
                      </View>
                    )}
                    {!!flags[pos].length && (
                      <Text style={s.warning}>{flags[pos].join(" · ")}</Text>
                    )}
                    <Disclosure label="Private reading evidence">
                      <Text selectable style={s.text}>
                        {r.evidence || "No reading available."}
                      </Text>
                    </Disclosure>
                  </View>
                  <View
                    style={{ flex: wide ? 1 : undefined, gap: 10, minWidth: 0 }}
                  >
                    <F
                      label="Question for client · included in delivery"
                      value={r.question}
                      on={(question) => update({ question })}
                      multi
                    />
                    {j.fields.map((f, k) => (
                      <F
                        key={f}
                        label={f + (j.required.includes(f) ? " *" : "")}
                        value={r.values[k]}
                        on={(v) =>
                          update({
                            values: ref.current!.rows[pos].values.map(
                              (old, n) => (k === n ? v : old),
                            ),
                          })
                        }
                      />
                    ))}
                  </View>
                </View>
                <B
                  primary
                  title={
                    r.reviewed ? "Reopen row" : "Mark reviewed and continue"
                  }
                  on={() => {
                    update({ reviewed: !r.reviewed });
                    if (!r.reviewed && pos + 1 < j.rows.length) move(pos + 1);
                    top();
                  }}
                />
                <View style={s.row}>
                  <B
                    title={r.omit ? "Restore row" : "Exclude row"}
                    on={() => update({ omit: !r.omit })}
                  />
                  <B
                    title="Add item from this view"
                    on={() => {
                      patch({
                        history: snapshot(j),
                        rows: [
                          ...j.rows,
                          {
                            id: id(),
                            sources: [photo],
                            values: j.fields.map(() => ""),
                            question: "",
                            evidence: "",
                          },
                        ],
                      });
                      move(j.rows.length);
                    }}
                  />
                </View>
                <Disclosure label="Combine rows or separate a photo">
                  {txt(
                    "Combine only matching items. Conflicting values become questions. Check quantities before delivery.",
                  )}
                  <F label="Other row number" value={other} on={pair} />
                  <B
                    title="Combine both rows and keep every photo"
                    disabled={
                      !Number.isInteger(+other) ||
                      !j.rows[+other - 1] ||
                      +other - 1 === pos ||
                      r.omit ||
                      j.rows[+other - 1]?.omit
                    }
                    on={() => {
                      const i = +other - 1;
                      patch({
                        history: snapshot(j),
                        rows: j.rows
                          .map((v, n) =>
                            n === pos ? merge(r, j.rows[i], j.fields) : v,
                          )
                          .filter((_, n) => n !== i),
                      });
                      move(pos - (i < pos ? 1 : 0));
                    }}
                  />
                  {r.sources.length > 1 && (
                    <B
                      title="Move current photo to a new blank row"
                      on={() => {
                        patch({
                          history: snapshot(j),
                          rows: [
                            ...j.rows.map((v, n) =>
                              n === pos
                                ? {
                                    ...v,
                                    sources: v.sources.filter(
                                      (k) => k !== photo,
                                    ),
                                    reviewed: false,
                                  }
                                : v,
                            ),
                            {
                              id: id(),
                              sources: [photo],
                              values: j.fields.map(() => ""),
                              question: "",
                              evidence: "",
                            },
                          ],
                        });
                        move(j.rows.length);
                      }}
                    />
                  )}
                  {!!j.history.length && (
                    <B
                      title="Restore last snapshot"
                      on={() =>
                        confirm(
                          "Restore earlier rows?",
                          "Edits since the snapshot will be replaced.",
                          undo,
                        )
                      }
                    />
                  )}
                </Disclosure>
              </View>
            )}
            <Disclosure label="Paste corrected rows from ChatGPT or a spreadsheet">
              {txt(
                "Paste tab-separated rows in the displayed column order. Start each line with the original row number. Omit the header. Only listed rows change. Keep empty cells as tabs. Confirm permission before sharing client files.",
              )}
              <F label="Corrected rows" value={paste} on={put} multi />
              <B
                disabled={!paste.trim()}
                title="Apply corrections"
                on={() =>
                  run("Checking rows…", async () => {
                    const rows = [...j.rows],
                      seen = new Set<number>();
                    for (const line of paste.split(/\r?\n/).filter(Boolean)) {
                      const [n, ...values] = line.split("\t"),
                        i = +n - 1;
                      if (
                        !rows[i] ||
                        seen.has(i) ||
                        values.length !== j.fields.length
                      )
                        throw Error(
                          "Check row numbers and column count. No changes saved.",
                        );
                      seen.add(i);
                      rows[i] = { ...rows[i], values, reviewed: false };
                    }
                    await persist({ ...j, history: snapshot(j), rows });
                    put("");
                    notice("Corrections saved. Check the affected rows.");
                  })
                }
              />
            </Disclosure>
          </>
        )}
      </>
    );
    const draft = !!(unread.length || open || j.failures.length || !j.approved);
    const delivery = (
      <>
        <View style={s.card}>
          {heading(draft ? "Draft with review flags" : "Ready for delivery")}
          {txt(
            j.photos.length +
              " source views   ·   " +
              mapped.size +
              " mapped   ·   " +
              unread.length +
              " unread   ·   " +
              (j.photos.length - picked.length) +
              " excluded before reading",
          )}
          {txt(
            j.rows.length -
              excluded +
              " included rows   ·   " +
              excluded +
              " excluded   ·   " +
              open +
              " to check",
          )}
          {!!j.failures.length && (
            <Text style={s.warning}>
              {j.failures.length} import notices need attention on Sources.
            </Text>
          )}
          {draft && (
            <Text style={s.warning}>
              Only included rows are exported. Check missing views, duplicates
              and client questions before sending.
            </Text>
          )}
          {txt(
            "The Excel register contains clickable photos and a follow-up sheet. Anyone with the file can see the photos. The Sheets copy contains typed values and source filenames for import. Neither includes private notes or costs.",
          )}
          {[false, true].map((flat) => (
            <B
              key={String(flat)}
              primary={!flat}
              disabled={excluded === j.rows.length}
              title={
                (draft ? "Save draft" : "Export") +
                (flat
                  ? " · Google Sheets import (.xlsx)"
                  : " · Excel with photos")
              }
              on={() => run("Preparing workbook…", () => deliver(flat))}
            />
          ))}
          <B title="Return to review" on={() => change(2)} />
        </View>
        <View style={s.card}>
          {heading("Private project costs")}
          {txt(
            "Model estimate including pending reservations " + money(cost(j)),
          )}
          <F
            label="Client price ($)"
            value={j.fee}
            on={(fee) => patch({ fee })}
            money
          />
          <F
            label="Other costs including platform fees and Connects ($)"
            value={j.cost}
            on={(cost) => patch({ cost })}
            money
          />
          <F
            label="Your time in minutes"
            value={j.minutes}
            on={(minutes) => patch({ minutes })}
            money
          />
          {!!j.fee &&
            Number.isFinite(+j.fee - +j.cost) &&
            txt(
              "Estimated net before taxes $" +
                (+j.fee - +j.cost - cost(j)).toFixed(2) +
                (+j.minutes > 0
                  ? "   ·   $" +
                    (((+j.fee - +j.cost - cost(j)) * 60) / +j.minutes).toFixed(
                      2,
                    ) +
                    "/hr"
                  : ""),
            )}
          {txt(
            "Uses list prices before credits. Run history is under Brief. Archive this project there when finished.",
          )}
        </View>
      </>
    );
    return (
      <>
        <View style={s.row}>
          <B
            title="All projects"
            disabled={failedSave.current}
            on={() => opened()}
          />
          {txt(
            j.photos.length +
              " views   ·   " +
              j.rows.length +
              " rows   ·   " +
              money(cost(j)),
          )}
        </View>
        {!!running.length ? (
          <View style={s.card}>
            <ActivityIndicator />
            {heading("Processing " + running.length + " groups")}
            {txt(
              mapped.size +
                " of " +
                picked.length +
                " views saved. Submitted groups can process in the background. Reopen on this device within two hours. Server restarts may interrupt work.",
            )}
            <B
              title="Cancel waiting groups"
              on={() => run("Stopping…", () => poll(true))}
            />
          </View>
        ) : editing ? (
          <EditPlan
            value={plan(j)}
            save={(p) => revise(p, j.gemini)}
            close={() => edit(false)}
          />
        ) : (
          <>
            <View style={s.row}>
              {["Brief", "Sources", "Review", "Delivery"].map((v, n) => (
                <B key={v} title={v} primary={tab === n} on={() => change(n)} />
              ))}
            </View>
            {j.runs
              .slice(-4)
              .filter((t) => t.info)
              .map((t) => (
                <Text key={t.id} style={s.warning}>
                  {t.info} Check Sources to retry unread views. Paid attempts
                  retain their allowance if usage is unknown.
                </Text>
              ))}
            {[planForm, intake, review, delivery][tab]}
          </>
        )}
      </>
    );
  }
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.wrap, { maxWidth: wide ? 1050 : 660 }]}
      >
        <Text style={tag}>STUDIO / PRIVATE</Text>
        <Text accessibilityRole="header" style={s.title}>
          {j?.title || (creating ? "New project" : "Client projects")}
        </Text>
        {!!err && <Text style={s.warning}>{err}</Text>}
        {!!note && txt(note)}
        {failedSave.current && (
          <B
            title="Retry local save"
            on={() => run("Saving…", () => persist(ref.current!))}
          />
        )}
        {busy ? (
          <View style={s.card}>
            <ActivityIndicator />
            {heading(busy)}
            <B
              title="Stop after current step"
              on={() => {
                stop.current = true;
              }}
            />
          </View>
        ) : j ? (
          project(j)
        ) : (
          home()
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
