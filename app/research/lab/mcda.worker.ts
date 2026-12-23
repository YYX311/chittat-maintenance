import { calculate, robustnessBatches } from "../../../lib/v1/mcda";
import { describe } from "../../../lib/v1/lab-evaluate";
self.onmessage = ({ data: { matrix, concentration, demo } }) => {
  try {
    const batches = robustnessBatches(matrix, {
      seed: 311,
      iterations: 5000,
      concentration,
    });
    const step = () => {
      const r = batches.next();
      if (r.done) {
        const result = describe(matrix, r.value);
        const preview = demo
          ? { methods: calculate(matrix).methods, stats: r.value.methods }
          : null;
        self.postMessage({ result, preview });
      } else {
        self.postMessage({ progress: r.value });
        setTimeout(step, 0);
      }
    };
    step();
  } catch {
    self.postMessage({ error: true });
  }
};
