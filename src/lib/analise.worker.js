import { analyze } from './analise.js';
self.onmessage = async e => {
  try { self.postMessage({ pecas: await analyze(e.data, pecas => self.postMessage({ pecas })), fim: true }); } catch (err) { self.postMessage({ erro: String(err && err.message) }); }
};
