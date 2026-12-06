#!/bin/bash
set -euo pipefail
echo "=== TypeScript Check ==="
node node_modules/@typescript/native/bin/tsc --noEmit --pretty false
echo "PASS: No TypeScript errors"
