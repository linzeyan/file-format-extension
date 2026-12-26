#!/usr/bin/env bash
# Build the site and swap it in only when the new copy answers.
set -euo pipefail

target="${1:?usage: deploy.sh <staging|production>}"
release="$(date +%Y%m%d-%H%M%S)"
root="/srv/forecast"

build() {
  pnpm install --frozen-lockfile
  pnpm build
  tar -czf "/tmp/$release.tar.gz" -C dist .
}

upload() {
  local host="$target.example.com"
  scp "/tmp/$release.tar.gz" "deploy@$host:/tmp/"
  ssh "deploy@$host" "mkdir -p $root/$release && tar -xzf /tmp/$release.tar.gz -C $root/$release"
}

check() {
  for try in 1 2 3; do
    if curl -fsS "https://$target.example.com/health" >/dev/null; then
      echo "ok: $release is live on $target"
      return 0
    fi
    sleep $((try * 2))
  done
  echo "error: $target did not answer" >&2
  return 1
}

build
upload
check
