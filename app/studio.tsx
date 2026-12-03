import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Redirect } from "expo-router";
import { useAuth } from "../contexts/AuthContext";
import { Alert } from "../lib/alerts";
import { StudioSwitch } from "../components/StudioSwitch";
import { Button, Field, s } from "../components/StudioControls";
import { Review } from "../components/StudioReview";
import { showStudio } from "../lib/studio/visibility";
import {
  api,
  local,
  presets,
  records,
  delivery,
  type Catalog,
  type Job,
  type Template,
} from "../lib/studio/model";
import { select, share } from "../lib/studio/io";
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Please retry.";
export default function Studio() {
  const { session } = useAuth(),
    uid = session?.user.id;
  if (!uid || !showStudio(uid)) return <Redirect href="/" />;
  return (
    <SafeAreaView style={s.page}>
      <StudioSwitch studio />
      <Desk key={uid} uid={uid} />
    </SafeAreaView>
  );
}
function Desk({ uid }: { uid: string }) {
  const [catalog, setCatalog] = useState<Catalog>(),
    [job, setJob] = useState<Job>(),
    [vision, setVision] = useState(false),
    [paid, setPaid] = useState(false);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [saving, setSaving] = useState("");
  const [template, pick] = useState(presets[0]),
    [name, setName] = useState(""),
    [columns, setColumns] = useState(""),
    [instructions, setInstructions] = useState("");
  const active = useRef(false),
    stop = useRef(false),
    revision = useRef(0),
    scroll = useRef<ScrollView>(null);
  useEffect(() => {
    active.current = true;
    let current = true;
    (async () => {
      const a = await api(uid, "access");
      if (a.studio !== true) throw Error("Access unavailable.");
      const c = JSON.parse(
        (await local(uid, "catalog")) || '{"jobs":[],"templates":[]}',
      );
      if (current) {
        setVision(a.vision === true);
        setCatalog(c);
      }
    })().catch((e) => {
      if (current) setError(message(e));
    });
    return () => {
      current = false;
      active.current = false;
      stop.current = true;
    };
  }, [uid, retry]);
  async function saveCatalog(c: Catalog) {
    await local(uid, "catalog", JSON.stringify(c));
    setCatalog(c);
  }
  async function save(j: Job) {
    setJob(j);
    const rev = ++revision.current;
    setSaving("Saving on this device…");
    try {
      await local(uid, j.id, JSON.stringify(j));
      if (revision.current === rev) setSaving("Saved on this device");
    } catch (e) {
      if (revision.current === rev)
        setSaving("Save failed. Keep this page open and export a copy.");
      throw e;
    }
  }
  function update(j: Job) {
    void save(j).catch((e) => setError(message(e)));
  }
  async function run(label: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError("");
    stop.current = false;
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }
  function top() {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  if (!catalog)
    return (
      <View style={s.wrap}>
        {error ? (
          <>
            <Text style={s.warning}>{error}</Text>
            <Button
              title="Retry"
              on={() => {
                setError("");
                setRetry((n) => n + 1);
              }}
            />
          </>
        ) : (
          <>
            <ActivityIndicator />
            <Text style={s.text}>
              Opening your private workspace. The first visit can take a minute.
            </Text>
          </>
        )}
      </View>
    );
  const c = catalog;
  function choose(t: Template) {
    pick(t);
    setColumns(t.fields.join(", "));
    setInstructions(t.instructions);
  }
  function setup(): Template {
    const fields =
      template.kind === "custom"
        ? columns.split(",").map((x) => x.trim())
        : template.fields;
    if (
      template.kind !== "cleanup" &&
      (fields.some((f) => !f || f.length > 55) ||
        fields.length > 20 ||
        new Set(fields.map((f) => f.toLowerCase())).size !== fields.length)
    )
      throw Error(
        "Enter 1 to 20 distinct column names, up to 55 characters each.",
      );
    return { ...template, fields, instructions };
  }
  async function create() {
    if (!name.trim()) throw Error("Name the project first.");
    const id = Date.now().toString(36),
      j: Job = {
        ...setup(),
        name: name.trim(),
        id,
        sources: [],
        fee: "",
        cost: "",
        tokens: 0,
        failures: [],
      };
    await local(uid, id, JSON.stringify(j));
    await saveCatalog({ ...c, jobs: [{ id, name: j.name }, ...c.jobs] });
    setJob(j);
    setName("");
    setPaid(false);
    setSaving("Saved on this device");
    top();
  }
  async function add(j: Job, mode: string) {
    const inputs = await select(mode, j.kind === "cleanup");
    let next = j;
    for (const [k, file] of inputs.entries()) {
      if (!active.current || stop.current) break;
      let page = 0,
        pages = 1;
      try {
        const data = await file.read();
        do {
          if (!active.current || stop.current) {
            throw Error("Import stopped. Remaining pages were skipped.");
          }
          setBusy(
            "Reading " +
              (k + 1) +
              " of " +
              inputs.length +
              " · " +
              file.name +
              " · page " +
              (page + 1),
          );
          if (next.sources.length >= 40)
            throw Error("40 sources reached. Start another project.");
          const result = await api(uid, "read", {
            kind: j.kind,
            fields: next.fields,
            instructions: j.instructions,
            vision: paid && j.kind !== "cleanup",
            name: file.name,
            data,
            page,
          });
          pages = result.pages;
          const candidate = {
            ...next,
            fields: result.fields,
            tokens: next.tokens + (result.usage?.total_tokens || 0),
            sources: [
              ...next.sources,
              {
                name: file.name,
                page: page + 1,
                image: result.image,
                text: result.text,
                rows: result.rows,
              },
            ],
          };
          if (
            records(candidate).length > 2000 ||
            new Blob([JSON.stringify(delivery(candidate))]).size > 24000000
          )
            throw Error(
              "Project limit reached. Split the remaining files into another project.",
            );
          next = candidate;
          await save(next);
          page++;
        } while (page < pages);
      } catch (e) {
        next = {
          ...next,
          failures: [
            ...next.failures,
            file.name + " · page " + (page + 1) + " · " + message(e),
          ],
        };
        await save(next);
      }
    }
    if (stop.current && active.current)
      setError("Import stopped. Check the source count before exporting.");
  }
  function exportFile(j: Job) {
    void run("Preparing Excel…", async () => {
      const payload = delivery(j);
      const b = await api(uid, "export", payload);
      await share(
        b,
        (j.name
          .replace(/[^a-zA-Z0-9 _-]/g, "")
          .trim()
          .slice(0, 62) || "Register") + ".xlsx",
      );
    });
  }
  const all = job ? records(job) : [],
    included = all.filter((x) => !x.r.omit),
    issues = included.filter((x) => x.duplicate || x.missing || x.r.review);
  const clean = job?.kind === "cleanup";
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.wrap}
      >
        <Text style={s.eyebrow}>Studio / Private</Text>
        <Text style={s.title}>{job?.name || "Client projects"}</Text>
        {!!error && <Text style={s.warning}>{error}</Text>}
        {!!busy ? (
          <View style={s.card}>
            <ActivityIndicator />
            <Text style={s.text}>{busy}</Text>
            {busy.startsWith("Reading") && (
              <Button
                title="Stop after this page"
                on={() => {
                  stop.current = true;
                }}
              />
            )}
          </View>
        ) : !job ? (
          <>
            <Text style={s.text}>
              Only this browser or device holds your drafts. Keep a copy of
              every export before clearing local data.
            </Text>
            {c.jobs.length > 0 && (
              <View style={s.card}>
                <Text style={s.h}>Recent projects</Text>
                {c.jobs.map((j) => (
                  <Button
                    key={j.id}
                    title={j.name}
                    on={() =>
                      run("Opening…", async () => {
                        const data = await local(uid, j.id);
                        if (!data) throw Error("Draft missing on this device.");
                        setJob(JSON.parse(data));
                        setPaid(false);
                        setSaving("Saved on this device");
                        top();
                      })
                    }
                  />
                ))}
              </View>
            )}
            <View style={s.card}>
              <Text style={s.h}>Start a project</Text>
              <Field label="Project name" value={name} on={setName} />
              <Text style={s.label}>What are you delivering?</Text>
              <View style={s.row}>
                {[...presets, ...c.templates].map((t, i) => (
                  <Button
                    key={i}
                    title={t.name}
                    primary={template === t}
                    on={() => choose(t)}
                  />
                ))}
              </View>
              {template.kind === "serial" ? (
                <Text style={s.text}>
                  One device per photo. Capture the asset tag, device and serial
                  number. Check each reading against the label.
                </Text>
              ) : template.kind === "cleanup" ? (
                <Text style={s.text}>
                  Import CSV or a single Excel sheet with headers and values.
                  Clean extra spaces, compare duplicates and choose which rows
                  to keep. Exports preserve identifiers as text.
                </Text>
              ) : (
                <>
                  <Field
                    label="Column names, separated by commas"
                    value={columns}
                    on={setColumns}
                    multi
                  />
                  <Text style={s.text}>
                    Standard reading looks for printed labels matching your
                    columns, such as Model followed by a colon and a value. Use
                    one Text column for transcription.
                  </Text>
                  <Field
                    label={
                      vision
                        ? "Instructions for optional vision"
                        : "Private review instructions"
                    }
                    value={instructions}
                    on={setInstructions}
                    multi
                  />
                  <Button
                    title="Save columns as a reusable template"
                    on={() =>
                      run("Saving…", async () => {
                        const t = {
                          ...setup(),
                          name: name.trim() + " template",
                        };
                        if (!name.trim())
                          throw Error(
                            "Enter a project name for this template.",
                          );
                        await saveCatalog({
                          ...c,
                          templates: [
                            ...c.templates.filter((v) => v.name !== t.name),
                            t,
                          ],
                        });
                        choose(t);
                      })
                    }
                  />
                </>
              )}
              <Button
                title="Create project"
                primary
                on={() => run("Creating…", create)}
              />
            </View>
          </>
        ) : (
          <>
            <View style={s.row}>
              <Button
                title="All projects"
                on={() => {
                  setJob(undefined);
                  setError("");
                  top();
                }}
              />
              <Text style={s.text}>{saving}</Text>
            </View>
            <View style={s.card}>
              <Text style={s.h}>
                {clean ? "Import spreadsheets" : "Add source files"}
              </Text>
              <Text style={s.text}>
                {clean
                  ? "CSV or single-sheet XLSX. Up to 2,000 rows and 20 columns."
                  : "Photos or PDF. Each page counts as a source. Excel includes resized copies of the photos."}{" "}
                Up to 40 sources, 12 MB each. Split large batches. Keep Studio
                open during import.
              </Text>
              {!!job.instructions && (
                <Text style={s.text}>{job.instructions}</Text>
              )}
              {!clean && vision && (
                <Button
                  title={
                    paid
                      ? "Paid vision on · switch to standard"
                      : "Use optional paid vision"
                  }
                  on={() =>
                    paid
                      ? setPaid(false)
                      : Alert.alert(
                          "Use paid vision for this project session?",
                          "This sends images and instructions to OpenAI and incurs separate API charges. Confirm client permission first.",
                          [
                            { text: "Cancel" },
                            { text: "Enable", onPress: () => setPaid(true) },
                          ],
                        )
                  }
                />
              )}
              {!clean && !paid && (
                <Text style={s.text}>
                  Standard text recognition is on. Check small print,
                  handwriting and similar characters. Custom instructions are
                  for your review.
                </Text>
              )}
              <View style={s.row}>
                <Button
                  primary
                  title={
                    clean
                      ? "Choose spreadsheet"
                      : Platform.OS === "web"
                        ? "Select photos or PDF"
                        : "Choose photos"
                  }
                  on={() => run("Choosing files…", () => add(job, "photos"))}
                />
                {!clean && Platform.OS !== "web" && (
                  <Button
                    title="Files or PDF"
                    on={() => run("Choosing files…", () => add(job, "file"))}
                  />
                )}
                {!clean && (
                  <Button
                    title="Camera"
                    on={() => run("Opening camera…", () => add(job, "camera"))}
                  />
                )}
              </View>
              {job.failures.length > 0 && (
                <>
                  <Text style={s.warning}>{job.failures.join("\n")}</Text>
                  <Button
                    title="Dismiss import notices"
                    on={() => update({ ...job, failures: [] })}
                  />
                </>
              )}
            </View>
            {!!all.length && (
              <>
                <View style={s.card}>
                  <Text style={s.h}>
                    {included.length} included · {issues.length} to check
                  </Text>
                  <Text style={s.text}>
                    {job.sources.length} sources loaded ·{" "}
                    {all.length - included.length} records excluded
                  </Text>
                  <Text style={s.text}>
                    {clean
                      ? "Register includes review flags. Import contains only your chosen data columns."
                      : "Open the workbook in Excel. Each photo link goes to an embedded image. Anyone with the file can view those images."}
                  </Text>
                  <Button
                    primary
                    disabled={!included.length}
                    title={
                      issues.length
                        ? "Export Excel with review flags"
                        : "Export Excel"
                    }
                    on={() => exportFile(job)}
                  />
                </View>
                <Review job={job} save={update} />
              </>
            )}
            <View style={s.card}>
              <Text style={s.h}>Private project costs</Text>
              <Text style={s.text}>
                Enter all costs, including platform fees. These figures stay out
                of Excel. Recorded vision tokens for successful imports ·{" "}
                {job.tokens}
              </Text>
              <Field
                label="Client price ($)"
                value={job.fee}
                on={(fee) => update({ ...job, fee })}
                money
              />
              <Field
                label="Total costs ($)"
                value={job.cost}
                on={(cost) => update({ ...job, cost })}
                money
              />
              <Text style={s.h}>
                {job.fee && job.cost && Number.isFinite(+job.fee - +job.cost)
                  ? "Estimated net $" + (+job.fee - +job.cost).toFixed(2)
                  : "Enter both amounts for estimated net"}
              </Text>
            </View>
            <Button
              danger
              title="Delete this local project"
              on={() =>
                Alert.alert(
                  "Delete project?",
                  "This removes the draft and its source copies from this device. Keep your exported workbook first.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Delete",
                      style: "destructive",
                      onPress: () =>
                        run("Removing…", async () => {
                          await local(uid, job.id, null);
                          await saveCatalog({
                            ...c,
                            jobs: c.jobs.filter((j) => j.id !== job.id),
                          });
                          setJob(undefined);
                          top();
                        }),
                    },
                  ],
                )
              }
            />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
