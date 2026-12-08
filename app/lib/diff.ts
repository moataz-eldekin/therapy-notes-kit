/** Word-level diff (longest common subsequence). Pure; used to show what the note changed. */
export type DiffOp = { type: "same" | "add" | "del"; text: string };

const key = (w: string) => w.toLowerCase().replace(/[^a-z0-9.%/]/g, "");

export function wordDiff(before: string, after: string): DiffOp[] {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  const n = a.length;
  const m = b.length;
  // Long notes: fall back to "all changed" rather than an O(n*m) table that is too big.
  if (n * m > 4_000_000) return [{ type: "del", text: before }, { type: "add", text: after }];
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = key(a[i]) === key(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops: DiffOp[] = [];
  const push = (type: DiffOp["type"], text: string) => {
    const last = ops[ops.length - 1];
    if (last && last.type === type) last.text += ` ${text}`;
    else ops.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (key(a[i]) === key(b[j])) {
      // Same word; keep the note's spelling (it may only differ in case or punctuation).
      push("same", b[j]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) push("del", a[i++]);
    else push("add", b[j++]);
  }
  while (i < n) push("del", a[i++]);
  while (j < m) push("add", b[j++]);
  return ops;
}
