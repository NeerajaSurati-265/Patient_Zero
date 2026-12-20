#!/usr/bin/env bash
# Measure the treemap at 5k / 25k / 100k files against the production build.
# Each dataset gets its own API + `vite preview` pair (Playwright starts and stops them).
# Results: web/test-results/perf-<dataset>.json, summarised to web/perf-results.md.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build >/dev/null
out=perf-results.md
mkdir -p perf-out
echo "| Dataset | First frame | Draw p50 / p95 | Rects drawn | Layout p50 (worker) | Decode p50 (worker) | Scrub frame p50 / p95 / max | Long tasks | Hit-test p95 |" > "$out"
echo "|---|---|---|---|---|---|---|---|---|" >> "$out"
i=0
for ds in 5k 25k 100k; do
  db="data/pz_${ds}.db"; [ "$ds" = 100k ] && db="data/patient_zero.db"
  PZ_DB="$db" PZ_DATASET="$ds" PZ_API_PORT=$((8110 + i)) PZ_WEB_PORT=$((4180 + i)) PZ_WEB_MODE=preview \
    npx playwright test --project=perf --reporter=line >/dev/null
  cp "test-results/perf-${ds}.json" perf-out/
  i=$((i + 1))
done
node -e '
const f = (n) => n.toFixed(1);
for (const ds of ["5k", "25k", "100k"]) {
  const r = require(`./perf-out/perf-${ds}.json`); const s = r.summary;
  console.log(`| ${ds} | ${f(r.firstFrameMs)} ms | ${f(s.draw.p50)} / ${f(s.draw.p95)} ms | ${Math.round(s.rects.p50)} | ${f(s.layout.p50)} ms | ${f(s.decode.p50)} ms | ${f(r.scrub.p50)} / ${f(r.scrub.p95)} / ${f(r.scrub.max)} ms | ${r.scrub.longTasks} | ${f(s.hitTest.p95)} ms |`);
}' >> "$out"
cat "$out"
