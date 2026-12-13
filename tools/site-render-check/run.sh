#!/usr/bin/env bash
# Run from the repo root:  bash tools/site-render-check/run.sh
# Renders the real landing-page templates and checks the layout features. No database, no network, no Next server.
set -euo pipefail
ROOT="$(pwd)"
TMP="$(mktemp -d)"
cat > "$TMP/tsconfig.json" <<JSON
{ "compilerOptions": { "jsx": "react-jsx", "module": "commonjs", "target": "es2020", "moduleResolution": "node", "esModuleInterop": true,
  "baseUrl": "$ROOT", "paths": { "@/*": ["./*"] }, "skipLibCheck": true }, "include": ["$ROOT/**/*"] }
JSON
for t in test-layout test-custom test-extras test-booking test-shisha test-events test-ticket-cart test-events-looks test-web-order; do
  NODE_OPTIONS="--require $ROOT/tools/site-render-check/stub.cjs" npx tsx --tsconfig "$TMP/tsconfig.json" tools/site-render-check/$t.tsx
done
# the calendar-file endpoint (a plain .ts file)
NODE_OPTIONS="--require $ROOT/tools/site-render-check/stub.cjs" npx tsx --tsconfig "$TMP/tsconfig.json" tools/site-render-check/test-ics.ts
