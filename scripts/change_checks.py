#!/usr/bin/env python3
"""Checks one change (base..head) for problems that need no AI to find.

    python3 scripts/change_checks.py --base origin/main [--head HEAD]

STOP  (exit 1): a secret, a new package with a known serious hole, failing changed tests.
STOP  (exit 2): a check could not run. That is never a pass.
LOOK  (exit 0): something for the reviewer to judge: code scan findings, or tests that would
                also pass without the change.

Uses git, gitleaks, semgrep and npm. Knows nothing about GitHub.
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

# ---- settings for this repository ----
CODE = re.compile(r"\.(ts|js|mjs|cjs)$")
TEST = re.compile(r"(^|/)test/|\.test\.ts$")
RUNNABLE_TEST = re.compile(r"(?<!\.e2e)\.test\.ts$")
RUN_TESTS = ["npx", "--no-install", "vitest", "run"]      # test files are added at the end
SEMGREP_RULES = ["p/default", "p/typescript"]
SEMGREP_CAN_STOP = False   # turn on once you have seen that its findings are worth stopping for
THE_CHECKS = re.compile(r"^\.github/workflows/|change_checks\.py$|(^|/)(\.semgrepignore|\.gitleaks\.toml|\.gitleaksignore|\.npmrc)$|(eslint|vitest)[^/]*config")
# ---------------------------------------


class CannotRun(Exception):
    pass


def run(cmd, cwd=None, env=None, timeout=600):
    try:
        return subprocess.run(cmd, cwd=cwd, env=env, timeout=timeout, stdin=subprocess.DEVNULL,
                              capture_output=True, text=True, errors="replace")
    except FileNotFoundError:
        raise CannotRun(f"{cmd[0]} is not installed")
    except subprocess.TimeoutExpired:
        raise CannotRun(f"{cmd[0]} took longer than {timeout} seconds")


def git(*args, **kw):
    p = run(["git", *args], **kw)
    if p.returncode:
        raise CannotRun(f"git {args[0]}: {p.stderr.strip()[:300]}")
    return p.stdout


def write_out(commit, dest):
    """Put the files of a commit in dest, without touching the working folder."""
    dest.mkdir()
    env = {**os.environ, "GIT_INDEX_FILE": str(dest) + ".index"}
    for args in (["read-tree", commit], ["checkout-index", "-a"]):
        git(f"--git-dir={GIT_DIR}", f"--work-tree={dest}", *args, cwd=dest, env=env)


def secrets(c):
    report = c.tmp / "secrets.json"
    p = run(["gitleaks", "git", ".", f"--log-opts={c.base}..{c.head}", "--redact", "--ignore-gitleaks-allow",
             "--no-banner", "--report-format=json", f"--report-path={report}"])
    if p.returncode not in (0, 1) or not report.exists():
        raise CannotRun("gitleaks: " + p.stderr.strip()[-300:])
    for x in json.loads(report.read_text() or "[]"):
        c.stop.append(f"`{x['File']}:{x['StartLine']}` possible secret ({x['RuleID']}). "
                      "Replace the key first: deleting the line leaves it in git history.")


def packages(c):
    if not any(Path(f).name in ("package.json", "package-lock.json") for f in c.files):
        return
    found = []
    for tree in (c.old, c.new):
        p = run(["npm", "audit", "--json", "--package-lock-only"], cwd=tree)
        try:
            found.append({(name, v["url"]): (v["severity"], v["title"])
                          for name, pkg in json.loads(p.stdout)["vulnerabilities"].items()
                          for v in pkg["via"] if isinstance(v, dict)})
        except (ValueError, KeyError):
            raise CannotRun("npm audit: " + (p.stderr or p.stdout).strip()[-300:])
    for (name, url), (severity, title) in found[1].items():
        if (name, url) not in found[0]:
            (c.stop if severity in ("high", "critical") else c.look).append(
                f"this change brings in `{name}` with a known {severity} problem: {title} ({url})")


def code_scan(c):
    files = [f for f in c.files if CODE.search(f) and (c.new / f).is_file()]
    if not files:
        return
    found = []
    for tree in (c.old, c.new):
        here = [f for f in files if (tree / f).is_file()]
        rows = []
        if here:
            p = run(["semgrep", "scan", "--metrics=off", "--disable-version-check", "--disable-nosem", "--json", "--quiet",
                     *[x for r in SEMGREP_RULES for x in ("--config", r)], *here], cwd=tree)
            if p.returncode not in (0, 1):
                raise CannotRun("semgrep: " + (p.stderr or p.stdout).strip()[-300:])
            for r in json.loads(p.stdout)["results"]:
                text = (tree / r["path"]).read_text(errors="replace").splitlines()
                rows.append(((r["check_id"], r["path"], text[r["start"]["line"] - 1].strip()), r))
        found.append(rows)
    before = {key for key, _ in found[0]}
    for key, r in found[1]:
        if key not in before:
            serious = SEMGREP_CAN_STOP and r["extra"]["severity"] in ("ERROR", "HIGH", "CRITICAL") and not TEST.search(r["path"])
            (c.stop if serious else c.look).append(
                f"`{r['path']}:{r['start']['line']}` {r['extra']['message'].strip()} ({r['check_id'].split('.')[-1]})")


def edited_checks(c):
    hit = [f for f in c.files if THE_CHECKS.search(f)]
    if hit:
        c.look.append("this change edits the checks themselves, read these by hand: " + ", ".join(f"`{f}`" for f in hit))


def tests(c):
    """Put the old code under the new tests. A test that protects the change must now fail."""
    code = [f for f in c.files if CODE.search(f) and not TEST.search(f) and not THE_CHECKS.search(f)]
    if not code:
        return
    changed = [f for f in c.files if RUNNABLE_TEST.search(f) and (c.new / f).is_file()]
    if not changed:
        c.look.append("code changed but no unit test did: " + ", ".join(f"`{f}`" for f in code[:10])
                      + ". Right for a pure refactor or a rename, wrong for new behaviour or a bug fix.")
        return
    modules = Path("node_modules").resolve()
    if not modules.is_dir():
        raise CannotRun("node_modules is missing, run npm ci first")
    (c.new / "node_modules").symlink_to(modules)
    first = run([*RUN_TESTS, *changed], cwd=c.new)
    if first.returncode:
        c.stop.append("the changed tests fail:\n```\n" + (first.stdout + first.stderr)[-1500:] + "\n```")
        return
    for f in code:
        target = c.new / f
        if not target.parent.resolve().is_relative_to(c.new.resolve()):
            raise CannotRun(f"{f} is behind a link that leaves the repository")
        target.unlink(missing_ok=True)
        if (c.old / f).is_file():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(c.old / f, target)
    same = [f for f in changed if run([*RUN_TESTS, f], cwd=c.new).returncode == 0]
    if len(same) == len(changed):
        c.look.append("every changed test also passes on the old code, so no test proves this change works: "
                      + ", ".join(f"`{f}`" for f in same))
    elif same:
        c.look.append("these changed tests also pass on the old code: " + ", ".join(f"`{f}`" for f in same))


def main():
    global GIT_DIR
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--base", required=True)
    a.add_argument("--head", default="HEAD")
    c = a.parse_args()
    c.stop, c.look, broken = [], [], []
    with tempfile.TemporaryDirectory(prefix="change-checks-") as tmp:
        c.tmp, c.old, c.new = Path(tmp), Path(tmp, "old"), Path(tmp, "new")
        try:
            os.chdir(git("rev-parse", "--show-toplevel").strip())
            GIT_DIR = git("rev-parse", "--absolute-git-dir").strip()
            c.head = git("rev-parse", c.head + "^{commit}").strip()
            c.base = git("merge-base", c.base, c.head).strip()
            c.files = git("diff", "--name-only", "--no-renames", "-z", c.base, c.head).split("\0")[:-1]
            write_out(c.base, c.old)
            write_out(c.head, c.new)
        except CannotRun as e:
            sys.exit(f"STOP: {e}")
        for check in (secrets, packages, code_scan, edited_checks, tests):
            try:
                check(c)
            except Exception as e:
                broken.append(f"{check.__name__} could not run: {e}")
    print(f"## Change checks: {'STOP' if c.stop or broken else 'LOOK' if c.look else 'OK'}\n")
    print(f"{len(c.files)} files, {c.base[:7]}..{c.head[:7]}\n")
    for word, rows in (("STOP", c.stop), ("STOP", broken), ("LOOK", c.look)):
        for row in rows:
            print(f"- **{word}** {row}")
    sys.exit(1 if c.stop else 2 if broken else 0)


if __name__ == "__main__":
    main()
