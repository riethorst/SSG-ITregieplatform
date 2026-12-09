#!/usr/bin/env python3
"""Loop driver: applies ONE idea (add/remove features) to scope.json, commits, evaluates, keeps or resets.
Usage: run_experiment.py "<description>" +feat -feat ...   (run inside the autoresearch git repo)"""
import json, subprocess, sys, re
desc, ops = sys.argv[1], sys.argv[2:]
sh = lambda c: subprocess.run(c, shell=True, capture_output=True, text=True).stdout.strip()
best = float(open(".best").read()) if __import__("os").path.exists(".best") else -1
best_eff = int(open(".best_eff").read()) if __import__("os").path.exists(".best_eff") else 10**9
s = json.load(open("scope.json"))
for op in ops:
    f = op[1:]
    if op[0] == "+" and f not in s["features"]: s["features"].append(f)
    if op[0] == "-" and f in s["features"]: s["features"].remove(f)
json.dump(s, open("scope.json", "w"))
sh(f'git add scope.json && git commit -qm "{desc}"')
commit = sh("git rev-parse --short HEAD")
sh("python3 prepare.py > run.log 2>&1")
log = open("run.log").read()
m = re.search(r"^pmf_score: ([\d.]+)", log, re.M)
eff = int(re.search(r"^effort: (\d+)", log, re.M).group(1)) if m else 0
if not m:
    status, score = "crash", 0.0
else:
    score = float(m.group(1))
    status = "keep" if (score > best + 1e-9 or (abs(score - best) < 1e-9 and eff < best_eff)) else "discard"
with open("results.tsv", "a") as fh:
    fh.write(f"{commit}\t{score:.6f}\t{eff}\t{status}\t{desc}\n")
if status == "keep":
    open(".best", "w").write(str(score)); open(".best_eff", "w").write(str(eff))
else:
    sh("git reset -q --hard HEAD~1")
print(f"{status:7} {score:.4f} eff={eff:3}  {desc}")
if status == "keep": print("   " + [l for l in log.splitlines() if l.startswith(("satisfied", "weakest"))][0] + " / " + [l for l in log.splitlines() if l.startswith("weakest")][0])
if status == "crash": print("   " + log.strip().splitlines()[0])
