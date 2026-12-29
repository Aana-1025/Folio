// The passage and optional question stay in the worker. Never send a prompt
// over the network.
let model;
async function load(root) {
  const { env, pipeline } = await import(/* @vite-ignore */ root + 'transformers.min.js');
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = root;
  env.backends.onnx.wasm.wasmPaths = root;
  env.backends.onnx.wasm.numThreads = 1;
  // Without Content-Length a streaming callback causes repeated buffer copies
  // on compressed model responses. Let fetch allocate the response once.
  return pipeline('text2text-generation', 'flan', { device: 'wasm', dtype: 'q8' });
}
globalThis.onmessage = async ({ data: { root, source, style, question } }) => {
  try {
    if (!model) globalThis.postMessage({ progress: 'Loading FLAN-T5…' });
    const write = await (model ??= load(root));
    globalThis.postMessage({
      progress: question ? 'Finding the detail you asked about…' : 'Reading the passage on this device…',
    });
    const prompt = question
      ? source + '\n' + question
      : style === 'steps'
        ? 'Explain step by step: ' + source
        : source + '\nRewrite this sentence in simpler English.';
    const [result] = await write(prompt, {
      do_sample: false,
      max_new_tokens: question ? 40 : 96,
      repetition_penalty: 1.12,
    });
    globalThis.postMessage({ draft: result.generated_text.trim() });
  } catch {
    globalThis.postMessage({ error: true });
  }
};
