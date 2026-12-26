#!/bin/sh
# Decides whether enough has changed on the main branch to run the full test suite.
# Needs only git, so a scheduled job can run it without starting an agent.
#
# Exit code: 0 a full run is due, 1 not due, 2 the check itself failed.
set -u

usage() {
  cat <<'USAGE'
Usage: full-run-due.sh [options]

  --lines <n>       Changed lines that make a full run due (default: 300)
  --shared <path>   A full run is due if anything here changed, whatever its size. Repeatable
  --ignore <path>   Don't count changes here. Repeatable. Markdown files are never counted
  --branch <name>   Main branch (default: main)
  --tag <name>      Tag on the last commit that passed a full run (default: last-full-run)
  --remote <name>   Git remote (default: origin)

Paths are git pathspecs from the top of the repository, such as src/core or '*.sql'.
USAGE
}

fail() {
  echo "full-run-due: $1" >&2
  exit 2
}

lines=300
branch=main
tag=last-full-run
remote=origin
newline='
'
shared=
ignored=

while [ $# -gt 0 ]; do
  case $1 in
    --help) usage; exit 0 ;;
    --lines | --shared | --ignore | --branch | --tag | --remote)
      [ $# -ge 2 ] && [ -n "$2" ] || fail "$1 needs a value"
      case $1 in
        --lines) lines=$2 ;;
        --shared) shared="$shared:(top)$2$newline" ;;
        --ignore) ignored="$ignored:(top,exclude)$2$newline" ;;
        --branch) branch=$2 ;;
        --tag) tag=$2 ;;
        --remote) remote=$2 ;;
      esac
      shift 2
      ;;
    *) usage >&2; fail "unknown option $1" ;;
  esac
done

case $lines in
  '' | *[!0-9]*) fail "--lines must be a whole number" ;;
esac

git fetch --quiet "$remote" "+refs/heads/$branch:refs/remotes/$remote/$branch" || fail "could not fetch $branch"
head=$(git rev-parse --verify --quiet "refs/remotes/$remote/$branch^{commit}") || fail "no branch $branch"

git ls-remote --exit-code "$remote" "refs/tags/$tag" >/dev/null
case $? in
  0) ;;
  2) echo "Full run due: no full run is recorded yet"; exit 0 ;;
  *) fail "could not read the tag $tag" ;;
esac
git fetch --quiet --no-tags "$remote" "+refs/tags/$tag:refs/tags/$tag" || fail "could not fetch the tag $tag"
last=$(git rev-parse --verify --quiet "refs/tags/$tag^{commit}") || fail "the tag $tag is not on a commit"

# Paths may contain spaces and wildcards, so split only on new lines and don't expand them.
IFS=$newline
set -f

if [ -n "$shared" ]; then
  changed=$(git diff --name-only --no-renames "$last" "$head" -- $shared) || fail "could not compare the commits"
  if [ -n "$changed" ]; then
    echo "Full run due: shared code changed since the last full run"
    echo "$changed"
    exit 0
  fi
fi

# A binary file has no lines, so git prints "-" for it, which counts as 0.
stat=$(git diff --numstat --no-renames "$last" "$head" -- ':(top)' ':(top,exclude)*.md' $ignored) ||
  fail "could not compare the commits"
total=$(printf '%s\n' "$stat" | awk '{ n += $1 + $2 } END { print n + 0 }')

if [ "$total" -ge "$lines" ]; then
  echo "Full run due: $total lines changed since the last full run (limit: $lines)"
  exit 0
fi
echo "No full run needed: $total lines changed since the last full run (limit: $lines)"
exit 1
