#!/bin/bash
# Runs ESLint over client/src. Zero errors are required.
# Warnings (no-explicit-any, exhaustive-deps) are reported but do not fail the check.
set -e

echo "=== ESLint Check ==="

npx --no-install eslint client/src/

echo "PASS: No ESLint errors"
