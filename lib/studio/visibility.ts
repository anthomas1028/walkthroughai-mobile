// Routing hint only. All operations require an independent signed identity check on the server.
export function showStudio(id?: string) {
  let n = 2166136261;
  for (const c of id || "") n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return (n >>> 0).toString(16) === "588439ae";
}
