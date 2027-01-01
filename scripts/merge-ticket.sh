#!/usr/bin/env bash
# Fusionne une branche de ticket dans la branche courante puis lance toute la suite.
# Usage : scripts/merge-ticket.sh <branche>
set -euo pipefail
git merge --no-ff "$1" -m "Merge $1"
npm install --no-audit --no-fund
npm run verify
git log --oneline -1
