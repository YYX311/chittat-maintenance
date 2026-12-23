"""Run from project root. No network or production credentials needed."""
import argparse
import hashlib
import io
import json
import warnings
from pathlib import Path
from zipfile import ZipFile

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
import statsmodels.api as sm
from scipy.optimize import linprog

if __package__:
    from .mcda import bootstrap
else:
    from mcda import bootstrap

SEED = 311
ADJUST = ["taskSeqToday", "itemCount", "flagCount", "late"]


def read(path):
    with ZipFile(path) as z:
        def raw(file):
            return z.read("Research_Export/" + file)
        entries = raw("checksums.sha256").decode().splitlines()
        seen = set()
        for line in entries:
            checksum, name = line.split("  ", 1)
            if name in seen or hashlib.sha256(raw(name)).hexdigest() != checksum:
                raise ValueError("Checksum mismatch: " + name)
            seen.add(name)
        if not {"snapshot.json", "manifest.json", "protocol.json", "observations.csv"} <= seen:
            raise ValueError("Incomplete archive")
        meta = json.loads(raw("manifest.json"))
        snap = json.loads(raw("snapshot.json"))
        if (meta["schema"] != "first-review-observation-v2" or meta["schema"] != snap["schema"]
                or hashlib.sha256(raw("snapshot.json")).hexdigest() != meta["hash"]
                or meta["version"] != snap["protocol"]["version"]
                or meta["protocolId"] != snap["protocol"]["id"]
                or meta["scope"] != snap["protocol"]["stage"]
                or json.loads(raw("protocol.json")) != snap["protocol"]):
            raise ValueError("Bad snapshot or protocol")
        table = pd.read_csv(io.BytesIO(raw("observations.csv")))
        data = pd.DataFrame(snap["rows"], columns=table.columns)
        if len(data) != snap["flow"]["reviewed"] or data.caseKey.duplicated().any():
            raise ValueError("Invalid analysis unit")
        if len(data) and (not data.returned.isin([0, 1]).all() or list(data.caseKey) != list(table.caseKey)):
            raise ValueError("Invalid outcome or case linkage")
        return meta, snap, data


def model(d, limits, out):
    if not limits:
        return "Pilot thresholds not locked"
    if d.workerCluster.nunique() < limits["minWorkers"] or len(d) < limits["minOrders"]:
        return "Insufficient workers or orders"
    if pd.crosstab(d.promptShown, d.returned).reindex(index=[0, 1],columns=[0, 1],fill_value=0).min().min() < limits["minCell"]:
        return "Sparse outcomes"
    def fit(frame, reviewer=False):
        x = frame[["promptShown", *ADJUST]].astype(float)
        if reviewer:
            x = pd.concat([x, pd.get_dummies(frame.reviewerCluster, drop_first=True, dtype=float)], axis=1)
        x = sm.add_constant(x, has_constant="add")
        if np.linalg.matrix_rank(x) != x.shape[1]:
            raise ValueError("Rank deficient")
        feasible = linprog(np.zeros(x.shape[1]), A_ub=-x.values*(2*frame.returned.values[:,None]-1),
                           b_ub=-np.ones(len(frame)), bounds=(None,None))
        if feasible.status != 2:
            raise ValueError("Separation or inconclusive check")
        with warnings.catch_warnings():
            warnings.simplefilter("error")
            fitted = sm.GEE(frame.returned.astype(float), x, groups=frame.workerCluster,
                            family=sm.families.Binomial()).fit()
        ci = fitted.conf_int().loc["promptShown"].to_list()
        values = np.exp([fitted.params["promptShown"], *ci])
        if not fitted.converged or not np.isfinite(values).all():
            raise ValueError("Unstable GEE")
        return values
    try:
        results = [fit(d),fit(d,True)]
        rng = np.random.default_rng(SEED)
        clusters = [a for _,a in d.groupby("workerCluster")]
        boot = []
        for _ in range(limits["replicates"]):
            sample = pd.concat([clusters[k].assign(workerCluster=i) for i,k in
                                enumerate(rng.integers(len(clusters),size=len(clusters)))],ignore_index=True)
            boot.append(fit(sample)[0])
        results.append([np.median(boot),*np.percentile(boot,[2.5,97.5])])
        pd.DataFrame(results,index=["GEE","Reviewer sensitivity","Cluster bootstrap"],
                     columns=["OR","low","high"]).to_csv(out/"Table4.csv")
        return "Exploratory adjusted association only"
    except (ValueError, Warning, ArithmeticError, np.linalg.LinAlgError) as exc:
        return "Inference blocked: " + str(exc)


def run(path, out):
    meta,snap,data=read(path)
    out.mkdir(parents=True,exist_ok=True)
    if any(out.iterdir()):
        raise ValueError("Use an empty output directory to prevent mixing studies")
    flow=snap["flow"]
    if sum(flow.values()) != flow["submitted"]*2:
        raise ValueError("Sample flow mismatch")
    pd.Series(flow).to_csv(out/"flow.csv")
    data.isna().sum().to_csv(out/"missing.csv")
    d=data.loc[(data.eligible==True)&data.promptShown.notna()].copy()
    d["promptShown"]=d.promptShown.astype(int)
    data[ADJUST[:3]+["reviewMinutes"]].apply(pd.to_numeric).describe().to_csv(out/"Table1.csv")
    d.groupby("promptShown").returned.agg(["size","sum","mean"]).to_csv(out/"Table2.csv")
    data[["effort","fatigue","activeMs","refillCount","validationBlocks"]].apply(pd.to_numeric).describe().to_csv(out/"Table3.csv")
    d=d.dropna(subset=[*ADJUST,"workerCluster","reviewerCluster"])
    counts=d.groupby(ADJUST).promptShown.transform("nunique")
    support=d[counts==2]
    reason="No common support at identical pre-prompt conditions"
    if len(support):
        limits=snap["protocol"]["config"].get("modelLock") if meta["scope"]=="formal" else None
        reason=model(support,limits,out)
    if len(support):
        mcda = bootstrap(snap, SEED)
    else:
        mcda = {"status": "No common support at identical pre-prompt conditions"}
    (out / "mcda_bootstrap.json").write_text(json.dumps(mcda, indent=2, allow_nan=False), encoding="utf8")
    for i,(name,values) in enumerate([
            ("First review study",None),("Sample flow",flow),
            ("First response",data.loc[data.promptShown==True,"promptResponse"].fillna("Unknown").value_counts().to_dict()),
            ("Mental effort",data.effort.value_counts().sort_index().to_dict())],1):
        fig,ax=plt.subplots(figsize=(9,3.6))
        if values:
            sns.barplot(x=list(map(str,values)),y=list(values.values()),color="#3179ba",ax=ax)
        else:
            ax.axis("off")
            ax.text(.5,.5,"Eligibility → Display → Response → First review" if i==1 else "No observations",ha="center")
        ax.set_title(name+" | "+meta["scope"]+" | n="+str(len(data)))
        fig.tight_layout()
        fig.savefig(out/f"Figure{i}.png")
        plt.close(fig)
    report=dict(snapshot=meta["hash"],scope=meta["scope"],seed=SEED,reviewed=len(data),common_support=len(support),inference=reason)
    (out/"run.json").write_text(json.dumps(report,indent=2),encoding="utf8")
    print(report)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--input",type=Path,required=True)
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    run(args.input,args.output)
