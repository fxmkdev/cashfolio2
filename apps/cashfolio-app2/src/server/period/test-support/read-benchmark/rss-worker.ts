import { parentPort, workerData } from "node:worker_threads";

// RSS covers the entire Node process. A separate event loop can sample
// even during synchronous FIFO calculations and JSON serialization.
const peak: Int32Array = workerData;
setInterval(() => {
  const before = Atomics.load(peak, 0);
  const current = Math.ceil(process.memoryUsage.rss() / 1024);
  if (current > before) Atomics.compareExchange(peak, 0, before, current);
}, 2);
parentPort!.postMessage("ready");
