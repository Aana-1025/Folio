import { mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const out = (process.argv[2] || 'dist-pages') + '/ai';
const models = [
  {
    id: 'flan',
    name: 'flan-t5-small',
    version: '311454e83bc784267fd7eef5940ee854144abbec',
    files: {
      'config.json': 'a405fa336368f00e595e3a3f8f445e0318996f6d277008df11a577425a58e28d',
      'generation_config.json': '6a6163360ca1826ba86f43d38af8d46d960b14a43090b619a5604e0b0bbf896c',
      'tokenizer.json': 'd7af4599a1914d04aaf44839418757f40ccca4c78033edeba369484978378335',
      'tokenizer_config.json': '8463612fde6595bf924e405f08192e1c58887e71332db2b9b287052dd3e180e1',
      'onnx/encoder_model_quantized.onnx':
        '968ce399b8dcdfd4c36833db51e9f78f327f7272ee9e2777fc2b3c8693208e90',
      'onnx/decoder_model_merged_quantized.onnx':
        '73e2e942503221d7844715a8d824f68d8a2e878483f1c923849c177f0c441df1',
    },
  },
  {
    id: 'minilm',
    name: 'all-MiniLM-L6-v2',
    version: '751bff37182d3f1213fa05d7196b954e230abad9',
    files: {
      'config.json': '7135149f7cffa1a573466c6e4d8423ed73b62fd2332c575bf738a0d033f70df7',
      'tokenizer.json': 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
      'tokenizer_config.json': '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3',
      'onnx/model_quantized.onnx': 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
    },
  },
];
await mkdir(out, { recursive: true });
await copyFile('node_modules/@huggingface/transformers/LICENSE', out + '/LICENSE.txt');
await writeFile(
  out + '/NOTICE.txt',
  [
    'Transformers.js, FLAN-T5 small and all-MiniLM-L6-v2 (Apache-2.0)',
    'https://github.com/huggingface/transformers.js',
    ...models.map((m) => 'https://huggingface.co/Xenova/' + m.name + '/tree/' + m.version),
  ].join('\n'),
);
for (const file of [
  'transformers.min.js',
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.jsep.wasm',
])
  await copyFile('node_modules/@huggingface/transformers/dist/' + file, out + '/' + file);
for (const { id, name, version, files } of models) {
  if (id === 'minilm' && process.argv[2] === 'dist') continue;
  const cache = 'node_modules/.cache/folio/' + version;
  await mkdir(cache + '/onnx', { recursive: true });
  await mkdir(out + '/' + id + '/onnx', { recursive: true });
  for (const [file, sha] of Object.entries(files)) {
    const path = cache + '/' + file;
    const valid = (data) => data && createHash('sha256').update(data).digest('hex') === sha;
    let data = await readFile(path).catch(() => null);
    if (!valid(data)) {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const response = await fetch(
            'https://huggingface.co/Xenova/' + name + '/resolve/' + version + '/' + file,
            { signal: AbortSignal.timeout(150000) },
          );
          if (!response.ok) throw Error('Model download failed ' + name + ' ' + response.status);
          data = Buffer.from(await response.arrayBuffer());
          if (!valid(data)) throw Error('Unexpected model file ' + file);
          await writeFile(path, data);
          break;
        } catch (err) {
          if (attempt === 3) throw err;
        }
      }
    }
    await copyFile(path, out + '/' + id + '/' + file);
  }
}
