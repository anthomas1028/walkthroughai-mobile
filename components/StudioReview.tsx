import { useState } from "react";
import { View, Text, Image, ScrollView } from "react-native";
import { Button, Field, s } from "./StudioControls";
import { records, type Job, type Row } from "../lib/studio/model";
export function Review({ job, save }: { job: Job; save: (j: Job) => void }) {
  const [index, go] = useState(0),
    [raw, show] = useState(false),
    [zoom, magnify] = useState(false),
    [jump, setJump] = useState("");
  const all = records(job),
    i = Math.min(index, all.length - 1),
    x = all[i];
  if (!x) return null;
  const { r, ri, si, s: source } = x;
  function change(rows: Row[]) {
    save({
      ...job,
      sources: job.sources.map((t, k) => (k === si ? { ...t, rows } : t)),
    });
  }
  function edit(diff: Partial<Row>) {
    change(source.rows.map((v, k) => (k === ri ? { ...v, ...diff } : v)));
  }
  function nextIssue() {
    for (let n = 1; n <= all.length; n++) {
      const k = (i + n) % all.length,
        v = all[k];
      if (!v.r.omit && (v.r.review || v.duplicate || v.missing)) {
        go(k);
        return;
      }
    }
  }
  const picture = source.image ? (
    <Image
      accessibilityLabel={source.name}
      source={{ uri: "data:image/jpeg;base64," + source.image }}
      resizeMode="contain"
      style={zoom ? { width: 1400, height: 1050 } : s.photo}
    />
  ) : null;
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Text style={s.h}>
          Record {i + 1} of {all.length}
        </Text>
        <Button title="Next issue" on={nextIssue} />
      </View>
      <View style={s.row}>
        <Button title="Previous" disabled={!i} on={() => go(i - 1)} />
        <Button
          title="Next"
          disabled={i === all.length - 1}
          on={() => go(i + 1)}
        />
      </View>
      <Text style={s.text}>
        {source.name} · {r.line ? "Row " + r.line : "Page " + source.page}
      </Text>
      {picture && (
        <>
          {zoom ? (
            <ScrollView horizontal>
              <ScrollView style={{ height: 360 }} nestedScrollEnabled>
                {picture}
              </ScrollView>
            </ScrollView>
          ) : (
            picture
          )}
          <Button
            title={zoom ? "Fit photo" : "Enlarge photo"}
            on={() => magnify(!zoom)}
          />
        </>
      )}
      {x.duplicate && (
        <Text style={s.warning}>
          Possible duplicate. Both records stay in the export unless you exclude
          one.
        </Text>
      )}
      {x.missing && (
        <Text style={s.warning}>
          Serial missing. Leave it blank if the label is unclear.
        </Text>
      )}
      {r.review && !!r.note && <Text style={s.text}>{r.note}</Text>}
      {r.omit && (
        <Text style={s.warning}>Excluded from the client workbook.</Text>
      )}
      {job.fields.map((f, k) => (
        <Field
          key={k}
          label={f}
          value={r.values[k]}
          multi={r.values[k].length > 60 || f === "Text"}
          on={(v) =>
            edit({
              values: r.values.map((old, n) => (n === k ? v : old)),
              review: true,
            })
          }
        />
      ))}
      {(!!source.text || !!r.original) && (
        <Button
          title={raw ? "Hide original text" : "Show original text"}
          on={() => show(!raw)}
        />
      )}
      {raw && (
        <Text selectable style={s.text}>
          {r.original?.join("   |   ") || source.text}
        </Text>
      )}
      <Button
        primary
        title={r.review ? "Mark reviewed and continue" : "Reopen for review"}
        on={() => {
          edit({ review: !r.review });
          if (r.review) go(Math.min(i + 1, all.length - 1));
        }}
      />
      <View style={s.row}>
        <Button
          title={r.omit ? "Restore record" : "Exclude record"}
          on={() => edit({ omit: !r.omit })}
        />
        {job.kind !== "cleanup" && (
          <Button
            title="Add item from this photo"
            disabled={all.length >= 2000}
            on={() => {
              const rows = [...source.rows];
              rows.splice(ri + 1, 0, {
                values: job.fields.map(() => ""),
                note: "Enter the next item from this photo.",
                review: true,
              });
              change(rows);
              go(i + 1);
            }}
          />
        )}
      </View>
      {all.length > 10 && (
        <>
          <Field label="Jump to record number" value={jump} on={setJump} />
          <Button
            title="Go to record"
            disabled={
              !Number.isInteger(+jump) || +jump < 1 || +jump > all.length
            }
            on={() => go(+jump - 1)}
          />
        </>
      )}
    </View>
  );
}
