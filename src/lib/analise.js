// Análise do formato da peça, no próprio aparelho: altura, apoio na mesa e partes que ficam no ar.
// Cada peça vira uma grade de colunas (x, y); em cada coluna ficam os trechos de z com material.
import { openZip, readEntry } from './threemf.js';

const dec = new TextDecoder();
const attr = (tag, name) => { const m = tag.match(new RegExp('(?:^|[\\s:])' + name + '="([^"]*)"')); return m ? m[1] : ''; };
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const matrix = t => { const m = t.trim().split(/\s+/).map(Number); return m.length === 12 && m.every(Number.isFinite) ? m : ID; };
/** Aplica a e depois b (o 3MF usa vetor em linha). */
function mul(a, b) {
  const o = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c] + (r === 3 ? b[9 + c] : 0));
  return o;
}

/* Lê o XML direto dos bytes: um arquivo de 80 MB em texto não cabe na memória de um celular simples. */
function parseModel(u) {
  const objects = new Map(), items = [], n = u.length;
  let cur = null, p = 0;
  const numbers = out => { // lê até 3 atributos numéricos da tag, na ordem em que aparecem
    let k = 0;
    while (k < 3) {
      while (u[p] !== 34) { if (u[p] === 62 || p >= n) return; p++; }
      p++;
      let neg = false, v = 0, div = 0, exp = 0;
      if (u[p] === 45) { neg = true; p++; }
      for (; u[p] !== 34; p++) {
        const c = u[p];
        if (c >= 48 && c <= 57) { v = v * 10 + c - 48; div *= 10; }
        else if (c === 46) div = 1;
        else if (c === 101 || c === 69) { let e = ''; for (p++; u[p] !== 34; p++) e += String.fromCharCode(u[p]); exp = Number(e); break; }
        if (p >= n) return;
      }
      p++;
      v = (div ? v / div : v) * (exp ? 10 ** exp : 1);
      out.push(neg ? -v : v); k++;
    }
  };
  for (; p < n; p++) {
    if (u[p] !== 60) continue;
    const a = u[p + 1], b = u[p + 2], c = u[p + 3];
    if (cur && a === 118 && b === 101 && c === 114 && u[p + 7] !== 105) { p += 7; numbers(cur.v); } // <vertex
    else if (cur && a === 116 && b === 114 && c === 105 && u[p + 9] !== 115) { p += 9; numbers(cur.t); } // <triangle
    else if ((a === 111 && b === 98) || (a === 99 && b === 111 && u[p + 10] !== 115) || (a === 105 && b === 116)) { // <object, <component, <item
      let e = p; while (e < n && u[e] !== 62) e++;
      const tag = dec.decode(u.subarray(p, e));
      if (a === 111) { cur = { v: [], t: [], comps: [] }; objects.set(attr(tag, 'id'), cur); }
      else if (a === 99) cur && cur.comps.push({ id: attr(tag, 'objectid'), path: attr(tag, 'path'), m: matrix(attr(tag, 'transform')) });
      else if (attr(tag, 'printable') !== '0') items.push({ id: attr(tag, 'objectid'), m: matrix(attr(tag, 'transform')) });
      p = e;
    }
  }
  return { objects, items };
}

const TAN30 = Math.tan(Math.PI / 6), BRIDGE = 10; // ângulo de suporte e maior vão que o Bambu Studio atravessa sem suporte, em mm

function measure(meshes) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const s of meshes) {
    const w = s.w = new Float64Array(s.v.length), m = s.m;
    for (let i = 0; i < w.length; i += 3) {
      const x = s.v[i], y = s.v[i + 1], z = s.v[i + 2];
      const X = w[i] = x * m[0] + y * m[3] + z * m[6] + m[9], Y = w[i + 1] = x * m[1] + y * m[4] + z * m[7] + m[10], Z = w[i + 2] = x * m[2] + y * m[5] + z * m[8] + m[11];
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z;
    }
  }
  if (!(z1 > z0)) return null;
  // shortcut: a grade fica mais grossa em peça grande (400 colunas de lado); diminua o passo se faltar detalhe.
  const px = Math.max(0.4, Math.max(x1 - x0, y1 - y0) / 400), W = Math.ceil((x1 - x0) / px) + 2, H = Math.ceil((y1 - y0) / px) + 2;
  const at = [], zs = [], up = [];
  let area = 0, sloped = 0;
  for (const { w, t, m } of meshes) {
    const flip = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]) < 0 ? -1 : 1;
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
      const ux = w[b] - w[a], uy = w[b + 1] - w[a + 1], uz = w[b + 2] - w[a + 2], vx = w[c] - w[a], vy = w[c + 1] - w[a + 1], vz = w[c + 2] - w[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
      if (!(len > 0)) continue;
      area += len;
      const k = Math.abs(nz) / len;
      if (k > 0.17 && k < 0.985) sloped += len;
      if (k < 1e-6) continue;
      // Centro da coluna levemente deslocado, para não cair em cima das arestas alinhadas.
      const gx = v => (v - x0) / px + 0.4871, gy = v => (v - y0) / px + 0.4933;
      const ax = gx(w[a]), ay = gy(w[a + 1]), bx = gx(w[b]), by = gy(w[b + 1]), cx = gx(w[c]), cy = gy(w[c + 1]);
      const d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), i1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx)));
      const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), j1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy)));
      for (let y = j0; y <= j1; y++) for (let x = i0; x <= i1; x++) {
        const s = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / d, r = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / d;
        if (s < 0 || r < 0 || s + r > 1) continue;
        at.push(y * W + x); zs.push(w[a + 2] + s * uz + r * vz - z0); up.push(nz * flip > 0 ? -1 : 1);
      }
    }
  }
  // Junta os cruzamentos por coluna e forma os trechos com material.
  const N = W * H, first = new Int32Array(N + 1);
  for (const q of at) first[q + 1]++;
  for (let i = 0; i < N; i++) first[i + 1] += first[i];
  const order = new Int32Array(at.length), fill = first.slice();
  for (let i = 0; i < at.length; i++) order[fill[at[i]]++] = i;
  const col = new Array(N);
  for (let q = 0; q < N; q++) {
    if (first[q] === first[q + 1]) continue;
    const list = Array.from(order.subarray(first[q], first[q + 1])).sort((a, b) => zs[a] - zs[b] || up[b] - up[a]);
    const seg = [];
    let depth = 0, from = 0;
    for (const i of list) {
      const before = depth; depth += up[i];
      if (before <= 0 && depth > 0) from = zs[i];
      else if (before > 0 && depth <= 0) {
        if (seg.length && from - seg[seg.length - 1] < 0.05) seg[seg.length - 1] = zs[i];
        else if (zs[i] - from > 0.02) seg.push(from, zs[i]);
      }
    }
    if (seg.length) col[q] = seg;
  }
  const solid = (x, y, z) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const s = col[y * W + x];
    if (s) for (let i = 0; i < s.length; i += 2) if (z >= s[i] && z <= s[i + 1]) return true;
    return false;
  };
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  const anchored = (x, y, z, dx, dy) => { // distância até um apoio nesta direção, ou infinito
    for (let k = 1; k * px <= BRIDGE; k++) {
      if (solid(x + dx * k, y + dy * k, z - 0.3)) return k * px;
      if (!solid(x + dx * k, y + dy * k, z + 0.15)) return Infinity;
    }
    return Infinity;
  };
  const walled = (x, y, z) => N8.every(([dx, dy]) => { for (let i = x + dx, j = y + dy; i >= 0 && j >= 0 && i < W && j < H; i += dx, j += dy) if (solid(i, j, z)) return true; return false; });
  let base = 0;
  const air = new Float32Array(N).fill(-1), tops = new Map();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = col[y * W + x];
    if (!s) continue;
    if (s[0] <= 0.2) base++;
    const top = Math.round(s[s.length - 1] * 20); tops.set(top, (tops.get(top) || 0) + 1);
    for (let i = 0; i < s.length; i += 2) {
      const b = s[i];
      if (b <= 0.3) continue;
      if (N8.some(([dx, dy]) => solid(x + dx, y + dy, b - Math.hypot(dx, dy) * px * TAN30))) continue;
      if (anchored(x, y, b, 1, 0) + anchored(x, y, b, -1, 0) <= BRIDGE || anchored(x, y, b, 0, 1) + anchored(x, y, b, 0, -1) <= BRIDGE) continue;
      if (i > 0 && walled(x, y, b - 0.4)) continue; // bolso fechado por dentro: suporte ali não sairia
      air[y * W + x] = b;
      break;
    }
  }
  // Agrupa o que está no ar; só conta o que é largo (não é um filete de borda) ou começa solto, sem nada em volta.
  let support = 0;
  const seen = new Uint8Array(N);
  for (let q = 0; q < N; q++) {
    if (air[q] < 0 || seen[q]) continue;
    const stack = [q]; seen[q] = 1;
    let count = 0, wide = false, loose = true;
    while (stack.length) {
      const c = stack.pop(), x = c % W, y = (c - x) / W; count++;
      let around = 0;
      for (const [dx, dy] of N8) {
        const i = x + dx, j = y + dy, k = j * W + i;
        if (i < 0 || j < 0 || i >= W || j >= H || air[k] < 0) continue;
        around++;
        if (!seen[k]) { seen[k] = 1; stack.push(k); }
      }
      if (around === 8) wide = true;
      if (loose) for (let j = -3; j <= 3 && loose; j++) for (let i = -3; i <= 3; i++) if (solid(x + i, y + j, air[c] - 0.2)) { loose = false; break; }
    }
    const mm2 = count * px * px;
    if ((wide && mm2 >= 5) || (loose && mm2 >= 0.5)) support += mm2;
  }
  return { altura: z1 - z0, base: base * px * px, suporte: support, topoPlano: Math.max(0, ...tops.values()) * px * px, curvo: sloped / area };
}

/** Rotação que deita a peça sobre o lado de normal n. */
function layOn(n) {
  const w = n.map(v => -v), a = Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const c = cross(a, w), l = Math.hypot(...c), u = c.map(v => v / l), v = cross(w, u);
  return [u[0], v[0], w[0], u[1], v[1], w[1], u[2], v[2], w[2], 0, 0, 0];
}

/** Os maiores lados planos da peça (normais). Use depois de measure(), que deixa os pontos já posicionados em w. */
function flatSides(meshes) {
  const sides = new Map();
  for (const { w, t, m } of meshes) {
    const flip = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]) < 0 ? -1 : 1;
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
      const ux = w[b] - w[a], uy = w[b + 1] - w[a + 1], uz = w[b + 2] - w[a + 2], vx = w[c] - w[a], vy = w[c + 1] - w[a + 1], vz = w[c + 2] - w[a + 2];
      const n = [flip * (uy * vz - uz * vy), flip * (uz * vx - ux * vz), flip * (ux * vy - uy * vx)], len = Math.hypot(...n);
      if (!(len > 0)) continue;
      const key = n.map(v => Math.round(v / len * 50)).join(), s = sides.get(key);
      if (s) { s.area += len; s.n = s.n.map((v, k) => v + n[k]); } else sides.set(key, { area: len, n });
    }
  }
  return [...sides.values()].sort((a, b) => b.area - a.area).slice(0, 8).map(({ n }) => { const l = Math.hypot(...n); return n.map(v => v / l); });
}

/** Procura um lado em que a peça apoie mais e fique com bem menos partes no ar. Só responde quando o ganho é claro. */
function betterSide(meshes, now, deadline) {
  let best = null;
  for (const n of [[0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], ...flatSides(meshes)]) {
    if (performance.now() > deadline) break;
    if (n[2] < -0.9995) continue; // é o lado em que ela já está
    const m = layOn(n), r = measure(meshes.map(s => ({ v: s.v, t: s.t, m: mul(s.m, m) })));
    // Apoio de 4 cm² no mínimo: sem isso ele mandaria imprimir uma varinha em pé.
    if (r && r.base >= Math.max(400, now.base) && r.suporte <= now.suporte * 0.3 && (!best || r.suporte < best.suporte)) best = { suporte: r.suporte, lado: n[2] > 0.9995 ? 'invertida' : 'outro' };
  }
  return best ? best.lado : '';
}

/** Mede cada peça do projeto, na posição em que está na mesa. Peça repetida é medida uma vez só.
 *  onMeasured recebe as medidas antes da busca por posição melhor, que demora mais. */
async function analyze(buf, onMeasured) {
  const zip = openZip(buf), files = new Map();
  // shortcut: acima disso a memória de um celular estoura e a página fecha; leia em pedaços se aparecer arquivo real maior.
  if (zip.entries.reduce((t, e) => t + (/\.model$/.test(e.name) ? e.usize : 0), 0) > 400e6) throw new Error('modelo grande demais');
  const load = async path => {
    const name = path.replace(/^\//, '');
    if (!files.has(name)) { const e = zip.entries.find(x => x.name === name); files.set(name, e ? parseModel(await readEntry(zip, e)) : null); }
    return files.get(name);
  };
  const ROOT = '3D/3dmodel.model', root = await load(ROOT);
  if (!root) throw new Error('sem modelo');
  // Modificadores e peças negativas não são material impresso.
  const ms = zip.entries.find(e => e.name === 'Metadata/model_settings.config'), skip = new Set();
  if (ms) for (const o of dec.decode(await readEntry(zip, ms)).matchAll(/<object id="([^"]*)"[\s\S]*?<\/object>/g))
    for (const q of o[0].matchAll(/<part id="([^"]*)" subtype="([^"]*)"/g)) if (q[2] !== 'normal_part') skip.add(o[1] + '/' + q[1]);
  const out = [], done = new Set(), search = [];
  for (const it of root.items) {
    const key = it.id + '|' + it.m.slice(0, 9).join();
    if (done.has(key)) continue;
    done.add(key);
    const meshes = [];
    const walk = async (path, id, m, level) => {
      const f = await load(path), o = f && f.objects.get(id);
      if (!o || level > 8) return;
      if (o.t.length) meshes.push({ v: o.v, t: o.t, m });
      for (const c of o.comps) if (level || !skip.has(it.id + '/' + c.id)) await walk(c.path || path, c.id, mul(c.m, m), level + 1);
    };
    await walk(ROOT, it.id, it.m, 0);
    const r = meshes.length ? measure(meshes) : null;
    if (!r) continue;
    const piece = { id: it.id, ...r, virar: '' };
    out.push(piece);
    if (r.suporte >= 100) search.push([meshes, piece]);
  }
  if (!out.length) throw new Error('sem peça na mesa');
  if (onMeasured) onMeasured(out);
  // shortcut: 4 s no total para procurar posição melhor; passou disso, fica sem o aviso. Aumente se peça pesada precisar.
  const deadline = performance.now() + 4000;
  for (const [meshes, piece] of search) piece.virar = betterSide(meshes, piece, deadline);
  return out;
}

export { analyze };
