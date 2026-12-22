"""Synthetic checks only. Run after npm run test:lab:scale."""
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pandas as pd

from analysis.run import model, read, run


class OfflineValidation(unittest.TestCase):
    def test_repeatable_no_overlap(self):
        source = Path("tmp/lab-simulation/30.zip")
        with tempfile.TemporaryDirectory() as folder:
            a, b = (Path(folder) / s for s in ("a", "b"))
            run(source, a)
            run(source, b)
            self.assertFalse((a / "Table4.csv").exists())
            self.assertIn("No common support", (a / "run.json").read_text())
            for p in a.iterdir():
                self.assertEqual(p.read_bytes(), (b / p.name).read_bytes())

    def test_reject_changed_data(self):
        with tempfile.TemporaryDirectory() as folder:
            changed = Path(folder) / "modified.zip"
            with ZipFile("tmp/lab-simulation/30.zip") as src, ZipFile(changed, "w") as dest:
                for name in src.namelist():
                    dest.writestr(name, b"changed" if name.endswith("observations.csv") else src.read(name))
            with self.assertRaisesRegex(ValueError, "Checksum mismatch"):
                read(changed)

    def test_model_stops(self):
        meta, _, d = read(Path("tmp/lab-simulation/300.zip"))
        self.assertEqual(meta["scope"], "simulation")
        self.assertIn("not locked", model(d, None, None))
        d = d[d.promptShown.notna()].copy()
        d["promptShown"] = d.promptShown.astype(int)
        d["returned"] = np.ones(len(d), dtype=int)
        self.assertIn("Sparse", model(d, dict(minWorkers=3, minOrders=30, minCell=3), None))
        self.assertIn("Insufficient", model(d, dict(minWorkers=999, minOrders=30, minCell=3), None))
