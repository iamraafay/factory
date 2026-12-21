# Example holdout scenarios (demo fixtures)

These YAML files are **public demo fixtures** for Idea #001. They exist so the
sample apps and `npm run demo` can show a cheat being caught black-box.

They are **not** production holdout scenarios. Real holdout scenarios belong in an
encrypted CI secret (see [docs/holdout-secrets.md](../../docs/holdout-secrets.md)) or a private
repo that coding agents cannot read. The runner
never copies scenario files into the target checkout.

Do not treat a green run against this folder as proof that a private gate is in
place.
