import { mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const out = 'dist-pages/ai';
const version = '751bff37182d3f1213fa05d7196b954e230abad9';
const root = 'https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/' + version + '/';
const cache = 'node_modules/.cache/folio/' + version;
await mkdir(cache + '/onnx', { recursive: true });
await mkdir(out + '/minilm/onnx', { recursive: true });
await copyFile('node_modules/@huggingface/transformers/LICENSE', out + '/LICENSE.txt');
await writeFile(
  out + '/NOTICE.txt',
  'Transformers.js and Xenova/all-MiniLM-L6-v2 (Apache-2.0)\nhttps://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/' +
    version +
    '\nhttps://github.com/huggingface/transformers.js\n',
);
for (const file of [
  'transformers.min.js',
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.jsep.wasm',
]) {
  await copyFile('node_modules/@huggingface/transformers/dist/' + file, out + '/' + file);
}
for (const file of [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/model_quantized.onnx',
]) {
  const path = cache + '/' + file;
  let data = await readFile(path).catch(() => null);
  if (!data) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await fetch(root + file, { signal: AbortSignal.timeout(100000) });
        if (!response.ok) throw new Error('Model download failed ' + file + ' ' + response.status);
        data = Buffer.from(await response.arrayBuffer());
        await writeFile(path, data);
        break;
      } catch (err) {
        if (attempt === 3) throw err;
      }
    }
  }
  const expected = {
    'config.json': '7135149f7cffa1a573466c6e4d8423ed73b62fd2332c575bf738a0d033f70df7',
    'tokenizer.json': 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
    'tokenizer_config.json': '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3',
    'onnx/model_quantized.onnx': 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
  };
  if (createHash('sha256').update(data).digest('hex') !== expected[file])
    throw Error('Unexpected MiniLM file: ' + file);
  await copyFile(path, out + '/minilm/' + file);
}
