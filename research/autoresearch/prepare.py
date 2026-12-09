#!/usr/bin/env python3
"""FROZEN evaluation harness (autoresearch 'prepare.py' equivalent). Do NOT edit during the loop.

Evaluates scope.json (the ONLY mutable file) against research evidence (jtbd.json, features.json).
Prints:  pmf_score: <float>   effort: <int>   satisfied_personas: <list>
Metric (higher is better):
  pmf_score = 0.5 * weighted_job_coverage + 0.5 * ellis_proxy
  weighted_job_coverage = sum_p w_p * (sum_j imp*pain*cov_j / sum_j imp*pain)
  ellis_proxy = sum of weights of personas whose top-3 jobs (by imp*pain) average coverage >= 0.70
                (proxy for 'would be very disappointed if it disappeared', Sean Ellis 40% test)
Hard constraints (violations => crash, score 0): effort <= budget, all 'requires' satisfied.
"""
import json, sys, pathlib
here = pathlib.Path(__file__).parent
J = json.loads((here / "jtbd.json").read_text())
F = json.loads((here / "features.json").read_text())
scope_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else here / "scope.json"
S = json.loads(scope_path.read_text())["features"]

def main():
    feats = F["features"]
    unknown = [f for f in S if f not in feats]
    if unknown:
        print(f"CRASH unknown features {unknown}"); return
    missing = [(f, r) for f in S for r in feats[f]["requires"] if r not in S]
    if missing:
        print(f"CRASH missing deps {missing}"); return
    effort = sum(feats[f]["effort"] for f in S)
    if effort > F["budget"]:
        print(f"CRASH over budget effort={effort} budget={F['budget']}"); return
    cov = {}
    for f in S:
        for j, c in feats[f]["covers"].items():
            cov[j] = min(1.0, cov.get(j, 0) + c)
    wcov, ellis, sat = 0.0, 0.0, []
    for pid, p in J["personas"].items():
        jobs = [j for j in J["jobs"] if j["persona"] == pid]
        tot = sum(j["imp"] * j["pain"] for j in jobs)
        got = sum(j["imp"] * j["pain"] * cov.get(j["id"], 0) for j in jobs)
        wcov += p["weight"] * got / tot
        top3 = sorted(jobs, key=lambda j: -j["imp"] * j["pain"])[:3]
        if sum(cov.get(j["id"], 0) for j in top3) / len(top3) >= 0.70:
            ellis += p["weight"]; sat.append(pid)
    score = 0.5 * wcov + 0.5 * ellis
    print(f"pmf_score: {score:.6f}")
    print(f"coverage: {wcov:.6f}")
    print(f"ellis_proxy: {ellis:.6f}")
    print(f"effort: {effort}")
    print(f"satisfied_personas: {','.join(sat)}")
    weak = sorted(((cov.get(j['id'], 0), j['id'], j['text']) for j in J['jobs']))[:5]
    print("weakest_jobs: " + " | ".join(f"{i}={c:.2f}" for c, i, _ in weak))

main()
