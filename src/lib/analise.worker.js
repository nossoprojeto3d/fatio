import { analyze } from './analise.js';
self.onmessage = async e => {
  try { self.postMessage({ pecas: await analyze(e.data) }); } catch (err) { self.postMessage({ erro: String(err && err.message) }); }
};
