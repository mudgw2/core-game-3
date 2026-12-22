#!/usr/bin/env bash
set -euo pipefail

# Installs the supported Node.js toolchain on Ubuntu, then installs and builds
# CORE's pinned browser-side environment dependencies in this checkout.

if [[ -f /etc/os-release ]]; then
  . /etc/os-release
else
  echo "Cannot identify the operating system. This setup script supports Ubuntu." >&2
  exit 1
fi

if [[ "${ID:-}" != "ubuntu" ]]; then
  echo "This setup script supports Ubuntu; detected: ${PRETTY_NAME:-unknown}" >&2
  exit 1
fi

if ! command -v sudo >/dev/null 2>&1 && [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root or install sudo and run this script as a user with sudo access." >&2
  exit 1
fi

run_root() {
  if [[ "$(id -u)" -eq 0 ]]; then
    "$@"
  else
    sudo "$@"
  fi
}

PROJECT_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$PROJECT_ROOT"

if [[ ! -f package.json ]]; then
  echo "package.json was not found in $PROJECT_ROOT" >&2
  exit 1
fi

echo "Installing Node.js 22.x and npm..."
run_root apt-get update
run_root apt-get install -y ca-certificates curl
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
run_root apt-get install -y nodejs

echo
node --version
npm --version

echo
echo "Installing CORE environment dependencies..."
npm install

echo
echo "Building the Apache-served environment bundle..."
npm run build

BUNDLE="$PROJECT_ROOT/public/assets/build/environment/environment.js"
if [[ ! -s "$BUNDLE" ]]; then
  echo "Build completed but expected bundle is missing: $BUNDLE" >&2
  exit 1
fi

echo
echo "Environment engine setup completed."
echo "Bundle: $BUNDLE"
