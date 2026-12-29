let model;
const cache = new Map();
async function load(root) {
  const { env, pipeline } = await import(/* @vite-ignore */ root + 'transformers.min.js');
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = root;
  env.backends.onnx.wasm.wasmPaths = root;
  env.backends.onnx.wasm.numThreads = 1;
  return pipeline('feature-extraction', 'minilm', { device: 'wasm', dtype: 'q8' });
}
globalThis.onmessage = async ({ data: { id, question, quotes, root } }) => {
  try {
    const extract = await (model ??= load(root));
    if (!question) return globalThis.postMessage({ id, scores: [] });
    if (cache.size > 320) cache.clear();
    const missing = [question, ...quotes].filter((s) => !cache.has(s));
    for (let i = 0; i < missing.length; i += 6) {
      const batch = missing.slice(i, i + 6);
      const tensor = await extract(batch, { pooling: 'mean', normalize: true });
      tensor.tolist().forEach((vector, j) => cache.set(batch[j], vector));
      tensor.dispose();
    }
    const query = cache.get(question);
    const scores = quotes.map((q) => [q, cache.get(q).reduce((sum, v, j) => sum + v * query[j], 0)]);
    globalThis.postMessage({ id, scores });
  } catch (err) {
    globalThis.postMessage({ id, error: String(err) });
  }
};
