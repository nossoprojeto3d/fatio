// Lógica do 3MF: ler o ZIP, extrair as configurações do Bambu Studio, validar as alterações e gravar o arquivo novo.
// Não depende de nenhuma biblioteca (ZIP próprio sobre CompressionStream/DecompressionStream).
'use strict';
const CFG_PATH = 'Metadata/project_settings.config';
const MS_PATH = 'Metadata/model_settings.config';
const SLICE_PATH = 'Metadata/slice_info.config';
const OLD_SLICE = /^Metadata\/(plate_\d+\.gcode(\.md5)?|_rels\/model_settings\.config\.rels)$/;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

/* ---------- ZIP mínimo (leitura, cópia sem recompressão e escrita) ---------- */
const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function pipeThrough(u8, transform) {
  const stream = new Blob([u8]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
const inflateRaw = u8 => pipeThrough(u8, new DecompressionStream('deflate-raw'));
const deflateRaw = u8 => pipeThrough(u8, new CompressionStream('deflate-raw'));

function openZip(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('sem fim de diretório ZIP');
  const total = dv.getUint16(eocd + 10, true);
  const cdOff = dv.getUint32(eocd + 16, true);
  if (total === 0xFFFF || cdOff === 0xFFFFFFFF) throw new Error('ZIP64 não suportado');
  const entries = [];
  let p = cdOff;
  for (let i = 0; i < total; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('diretório ZIP inválido');
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const nameBytes = u8.slice(p + 46, p + 46 + nl);
    entries.push({
      flags: dv.getUint16(p + 8, true),
      method: dv.getUint16(p + 10, true),
      time: dv.getUint16(p + 12, true),
      date: dv.getUint16(p + 14, true),
      crc: dv.getUint32(p + 16, true),
      csize: dv.getUint32(p + 20, true),
      usize: dv.getUint32(p + 24, true),
      offset: dv.getUint32(p + 42, true),
      nameBytes,
      name: dec.decode(nameBytes)
    });
    p += 46 + nl + xl + cl;
  }
  return { u8, dv, entries };
}
function rawData(z, e) {
  const o = e.offset;
  if (z.dv.getUint32(o, true) !== 0x04034b50) throw new Error('cabeçalho local inválido');
  const start = o + 30 + z.dv.getUint16(o + 26, true) + z.dv.getUint16(o + 28, true);
  return z.u8.subarray(start, start + e.csize);
}
async function readEntry(z, e) {
  const raw = rawData(z, e);
  if (e.method === 0) return raw;
  if (e.method === 8) return inflateRaw(raw);
  throw new Error('compressão ' + e.method + ' não suportada');
}
const findEntry = (z, name) => z.entries.find(e => e.name === name);

async function newItem(nameBytes, text, orig) {
  const data = enc.encode(text);
  const crc = crc32(data);
  let method = 8, comp;
  try { comp = await deflateRaw(data); } catch (_) { comp = data; method = 0; }
  if (comp.length >= data.length) { comp = data; method = 0; }
  return {
    nameBytes, flags: 0x0800, method,
    time: orig ? orig.time : 0, date: orig ? orig.date : 0x0021,
    crc, csize: comp.length, usize: data.length, data: comp
  };
}
function writeZip(items) {
  const parts = [], cd = [];
  let off = 0;
  for (const it of items) {
    const n = it.nameBytes.length;
    const lh = new Uint8Array(30 + n), v = new DataView(lh.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, it.flags, true);
    v.setUint16(8, it.method, true); v.setUint16(10, it.time, true); v.setUint16(12, it.date, true);
    v.setUint32(14, it.crc, true); v.setUint32(18, it.csize, true); v.setUint32(22, it.usize, true);
    v.setUint16(26, n, true); v.setUint16(28, 0, true);
    lh.set(it.nameBytes, 30);
    parts.push(lh, it.data);
    const ch = new Uint8Array(46 + n), c = new DataView(ch.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(8, it.flags, true); c.setUint16(10, it.method, true);
    c.setUint16(12, it.time, true); c.setUint16(14, it.date, true);
    c.setUint32(16, it.crc, true); c.setUint32(20, it.csize, true); c.setUint32(24, it.usize, true);
    c.setUint16(28, n, true); c.setUint32(42, off, true);
    ch.set(it.nameBytes, 46);
    cd.push(ch);
    off += lh.length + it.data.length;
  }
  const cdSize = cd.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, items.length, true); e.setUint16(10, items.length, true);
  e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  return [...parts, ...cd, end];
}

/* ---------- Configurações que o app sabe alterar ---------- */
const GROUPS = ['Qualidade', 'Resistência', 'Suporte', 'Aderência', 'Velocidade', 'Temperatura', 'Resfriamento', 'Multicor'];
const PATTERNS = ['grid', 'gyroid', 'honeycomb', 'cubic', 'adaptivecubic', 'supportcubic', 'line', 'alignedrectilinear', 'triangles', 'tri-hexagon', 'lightning', '3dhoneycomb', 'concentric', 'hilbertcurve', 'archimedeanchords', 'octagramspiral', 'crosshatch', 'zig-zag'];
const S = {};
function def(key, label, group, type, o) { S[key] = Object.assign({ key, label, group, type }, o || {}); }
def('layer_height', 'Altura de camada', 'Qualidade', 'num', { min: 0.05, max: 0.32, unit: ' mm' });
def('initial_layer_print_height', 'Altura da primeira camada', 'Qualidade', 'num', { min: 0.08, max: 0.4, unit: ' mm' });
def('wall_generator', 'Gerador de paredes', 'Qualidade', 'enum', { list: ['classic', 'arachne'] });
def('seam_position', 'Posição da costura', 'Qualidade', 'enum', { list: ['nearest', 'aligned', 'back', 'random'] });
def('top_surface_pattern', 'Padrão da superfície superior', 'Qualidade', 'enum', { list: ['monotonic', 'monotonicline', 'alignedrectilinear', 'concentric', 'hilbertcurve', 'archimedeanchords', 'octagramspiral'] });
def('ironing_type', 'Topo alisado (ironing)', 'Qualidade', 'enum', { list: ['no ironing', 'top', 'topmost', 'solid'] });
def('elefant_foot_compensation', 'Compensação de pé de elefante', 'Qualidade', 'num', { min: 0, max: 2, unit: ' mm' });
def('detect_thin_wall', 'Detectar paredes finas', 'Qualidade', 'bool');
def('wall_loops', 'Quantidade de paredes', 'Resistência', 'int', { min: 1, max: 12 });
def('top_shell_layers', 'Camadas do topo', 'Resistência', 'int', { min: 0, max: 30 });
def('bottom_shell_layers', 'Camadas da base', 'Resistência', 'int', { min: 0, max: 30 });
def('sparse_infill_density', 'Densidade do preenchimento', 'Resistência', 'pct', { min: 0, max: 100 });
def('sparse_infill_pattern', 'Padrão do preenchimento', 'Resistência', 'enum', { list: PATTERNS });
def('only_one_wall_top', 'Uma parede só no topo', 'Resistência', 'bool'); // nome antigo, só em projetos de versões velhas
def('top_one_wall_type', 'Uma parede só no topo', 'Qualidade', 'enum', { list: ['not apply', 'all top', 'topmost'] });
def('enable_support', 'Suporte ligado', 'Suporte', 'bool');
def('support_type', 'Tipo de suporte', 'Suporte', 'enum', { list: ['normal(auto)', 'tree(auto)', 'normal(manual)', 'tree(manual)'] });
def('support_style', 'Estilo do suporte', 'Suporte', 'enum', { list: ['default', 'grid', 'snug', 'tree_slim', 'tree_strong', 'tree_hybrid', 'tree_organic'] });
def('support_threshold_angle', 'Ângulo de suporte', 'Suporte', 'int', { min: 0, max: 90, unit: '°' });
def('support_on_build_plate_only', 'Suporte só a partir da mesa', 'Suporte', 'bool');
def('support_top_z_distance', 'Distância vertical do suporte', 'Suporte', 'num', { min: 0, max: 1, unit: ' mm' });
def('brim_type', 'Tipo de borda na base', 'Aderência', 'enum', { list: ['auto_brim', 'brim_ears', 'outer_only', 'inner_only', 'outer_and_inner', 'no_brim'] });
def('brim_width', 'Largura da borda na base', 'Aderência', 'num', { min: 0, max: 30, unit: ' mm' });
def('skirt_loops', 'Voltas da saia', 'Aderência', 'int', { min: 0, max: 10 });
['initial_layer_speed:Velocidade da primeira camada', 'outer_wall_speed:Velocidade da parede externa', 'inner_wall_speed:Velocidade das paredes internas',
 'sparse_infill_speed:Velocidade do preenchimento', 'internal_solid_infill_speed:Velocidade do preenchimento sólido', 'top_surface_speed:Velocidade da superfície superior',
 'support_speed:Velocidade do suporte', 'bridge_speed:Velocidade de ponte', 'travel_speed:Velocidade de deslocamento'
].forEach(s => { const [k, l] = s.split(':'); def(k, l, 'Velocidade', 'num', { min: 5, max: 500, unit: ' mm/s' }); });
def('default_acceleration', 'Aceleração padrão', 'Velocidade', 'num', { min: 100, max: 20000, unit: ' mm/s²' });
def('nozzle_temperature', 'Temperatura do bico', 'Temperatura', 'int', { min: 160, max: 300, unit: ' °C' });
def('nozzle_temperature_initial_layer', 'Temperatura do bico (1ª camada)', 'Temperatura', 'int', { min: 160, max: 300, unit: ' °C' });
['hot_plate_temp:Mesa lisa', 'hot_plate_temp_initial_layer:Mesa lisa (1ª camada)', 'textured_plate_temp:Mesa texturizada', 'textured_plate_temp_initial_layer:Mesa texturizada (1ª camada)',
 'cool_plate_temp:Mesa fria', 'cool_plate_temp_initial_layer:Mesa fria (1ª camada)', 'eng_plate_temp:Mesa engenharia', 'eng_plate_temp_initial_layer:Mesa engenharia (1ª camada)',
 'supertack_plate_temp:Mesa SuperTack', 'supertack_plate_temp_initial_layer:Mesa SuperTack (1ª camada)',
 'epoxy_resin_plate_temp:Mesa epóxi', 'epoxy_resin_plate_temp_initial_layer:Mesa epóxi (1ª camada)'
].forEach(s => { const [k, l] = s.split(':'); def(k, 'Temperatura da ' + l.charAt(0).toLowerCase() + l.slice(1), 'Temperatura', 'int', { min: 0, max: 120, unit: ' °C' }); });
def('fan_min_speed', 'Ventoinha mínima', 'Resfriamento', 'int', { min: 0, max: 100, unit: '%' });
def('fan_max_speed', 'Ventoinha máxima', 'Resfriamento', 'int', { min: 0, max: 100, unit: '%' });
def('overhang_fan_speed', 'Ventoinha em overhang', 'Resfriamento', 'int', { min: 0, max: 100, unit: '%' });
def('close_fan_the_first_x_layers', 'Ventoinha desligada nas primeiras camadas', 'Resfriamento', 'int', { min: 0, max: 20 });
def('slow_down_layer_time', 'Tempo mínimo por camada', 'Resfriamento', 'int', { min: 0, max: 60, unit: ' s' });
def('filament_max_volumetric_speed', 'Vazão máxima do filamento', 'Resfriamento', 'num', { min: 1, max: 40, unit: ' mm³/s' });
def('enable_prime_tower', 'Torre de limpeza (prime tower)', 'Multicor', 'bool');
def('prime_tower_width', 'Largura da torre de limpeza', 'Multicor', 'num', { min: 10, max: 100, unit: ' mm' });

/** Marca pelo nome da impressora ("Creality K1C"). Vazio: marca que o Fatiô não atende. */
const brandOf = name => ['Bambu Lab', 'Creality'].find(b => String(name || '').toLowerCase().startsWith(b.toLowerCase())) || '';
const isCreality = p => brandOf(detect(p).printer) === 'Creality';
/** O programa em que a pessoa vai abrir o arquivo. */
const slicer = p => (isCreality(p) ? 'Creality Print' : 'Bambu Studio');
/** O arquivo é de outra marca: os comandos da máquina e os perfis não servem, e o programa dela não conhece a impressora do arquivo. */
const otherBrand = (p, printer) => !!printer && !!p.cfg.printer_model && brandOf(detect(p).printer) !== brandOf(printer);
/** A Creality chama de "organic" o suporte que a Bambu chama de "tree_organic"; com o nome errado ela usa o padrão, sem avisar. */
const optionsOf = (p, spec) => (spec.key === 'support_style' && isCreality(p) ? spec.list.map(x => (x === 'tree_organic' ? 'organic' : x)) : spec.list);

/* Limites que dependem do projeto, sempre do lado que protege a impressora e a peça. Cada valor numa chave
   por filamento tem o seu filamento: nas impressoras de dois bicos há mais de uma posição por filamento, e
   filament_self_index diz de quem é cada uma. */
const asList = v => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
function filamentAt(cfg, i, len) {
  const self = asList(cfg.filament_self_index);
  return self.length === len ? Number(self[i]) - 1 : i;
}
function limitsFor({ cfg, printer }, spec, i, len) {
  const { key } = spec, cur = Number(asList(cfg[key])[i]);
  // Vale o menor limite entre a impressora do arquivo e a que a pessoa escolheu.
  const machines = [cfg.printer_model || cfg.printer_settings_id, printer].join();
  if (/^nozzle_temperature/.test(key)) {
    const f = filamentAt(cfg, i, len);
    const lo = Number(asList(cfg.nozzle_temperature_range_low)[f]), hi = Number(asList(cfg.nozzle_temperature_range_high)[f]);
    const top = /Ender-3 V3 SE/i.test(machines) ? 260 : spec.max;
    const r = lo > 0 && hi > lo
      ? { min: Math.max(spec.min, lo), max: Math.min(top, hi) }
      : { min: Math.max(spec.min, cur - 20), max: Math.min(top, cur + 20) };
    if (r.min > r.max) throw new Error('O bico da sua impressora não chega a essa temperatura');
    return r;
  }
  if (/_plate_temp/.test(key)) {
    // Zero quer dizer que o fabricante não indica esta mesa para o filamento.
    if (!cur) throw new Error('Esta mesa não é indicada para o filamento do projeto');
    const top = /A1 mini/i.test(machines) ? 80 : 100;
    if (cur - 15 > top) throw new Error('A mesa da sua impressora não chega a essa temperatura');
    return { min: Math.max(0, cur - 15), max: Math.min(top, cur + 15) };
  }
  if (key === 'layer_height' || key === 'initial_layer_print_height') {
    const nozzle = Math.min(...asList(cfg.nozzle_diameter).map(Number).filter(n => n > 0), 0.8);
    const lows = asList(cfg.min_layer_height).map(Number).filter(n => n > 0), highs = asList(cfg.max_layer_height).map(Number).filter(n => n > 0);
    return { min: lows.length ? Math.max(...lows) : +(nozzle * 0.2).toFixed(2), max: highs.length ? Math.min(...highs) : +(nozzle * 0.7).toFixed(2) };
  }
  if (key === 'filament_max_volumetric_speed') return { min: spec.min, max: +(cur * 1.25).toFixed(2) };
  return spec;
}

function coerceOne(spec, v, cur, limits, options) {
  const t = spec.type;
  if (t === 'bool') {
    const s = String(v).trim().toLowerCase();
    if (['1', 'true', 'sim', 'on'].includes(s)) return '1';
    if (['0', 'false', 'nao', 'não', 'off'].includes(s)) return '0';
    throw new Error('"' + v + '" não é ligado/desligado (use 1 ou 0)');
  }
  if (t === 'enum') {
    let s = String(v).trim();
    // O Bambu Studio chama de "zig-zag" o que a tela dele mostra como Rectilinear; com o outro nome ele usa cubic.
    if (spec.key === 'sparse_infill_pattern' && /^rectilinear$/i.test(s)) s = 'zig-zag';
    if (spec.key === 'support_style' && /^(tree_)?organic$/i.test(s)) s = options.find(x => /organic$/.test(x));
    const hit = options.find(x => x.toLowerCase() === s.toLowerCase());
    if (!hit) throw new Error('"' + s + '" não é aceito aqui. Opções: ' + options.join(', '));
    return hit;
  }
  const raw = String(v).trim().replace('%', '').replace(',', '.');
  const n = Number(raw);
  if (raw === '' || !Number.isFinite(n)) throw new Error('"' + v + '" não é um número');
  if (t === 'int' && !Number.isInteger(n)) throw new Error('"' + v + '" precisa ser inteiro');
  if (n === parseFloat(cur)) return String(cur);
  const { min, max } = limits();
  if (!(n >= min && n <= max)) throw new Error(n + ' fica fora do limite seguro deste projeto (' + min + ' a ' + max + ')');
  if (t === 'pct') return n + '%';
  return String(+n.toFixed(4));
}
/* A IA às vezes manda a lista como texto ("[15]", "['0.2', '0.2']"): vira lista de verdade */
function unwrap(raw) {
  if (typeof raw === 'string' && /^\s*\[[\s\S]*\]\s*$/.test(raw)) {
    try { const a = JSON.parse(raw.replace(/'/g, '"')); if (Array.isArray(a)) raw = a; } catch (_) { /* segue como texto */ }
  }
  if (Array.isArray(raw) && raw.length === 1) return raw[0];
  return raw;
}
const materials = cfg => [...new Set(asList(cfg.filament_type).map(String))];
function coerce(spec, raw, p) {
  const { cfg } = p;
  raw = unwrap(raw);
  const before = cfg[spec.key], len = Array.isArray(before) ? before.length : 1;
  const one = (v, i) => coerceOne(spec, v, asList(before)[i], () => limitsFor(p, spec, i, len), optionsOf(p, spec));
  if (Array.isArray(before)) {
    const perFilament = FILAMENT_KEYS.has(spec.key), nFil = asList(cfg.filament_type).length;
    if (!Array.isArray(raw)) {
      if (perFilament && materials(cfg).length > 1) throw new Error('O projeto mistura ' + materials(cfg).join(' e ') + ': esta configuração precisa de um valor para cada filamento');
      raw = Array(len).fill(raw);
    } else if (perFilament && raw.length === nFil && len !== nFil && asList(cfg.filament_self_index).length === len) {
      const each = raw;
      raw = before.map((_, i) => each[filamentAt(cfg, i, len)]);
    }
    if (raw.length !== len) throw new Error('Esta configuração precisa de ' + len + ' valores (veio ' + raw.length + ')');
    return raw.map(one);
  }
  if (Array.isArray(raw)) throw new Error('Esta configuração recebe um único valor');
  return one(raw, 0);
}
function fmtVal(spec, v) {
  const unit = spec && spec.unit ? spec.unit : '';
  const one = x => String(x) + (/%$/.test(String(x)) ? '' : unit);
  if (Array.isArray(v)) {
    if (v.every(x => x === v[0])) return one(v[0]) + (v.length > 1 ? '  (×' + v.length + (FILAMENT_KEYS.has(spec && spec.key) ? ' filamentos)' : ' bicos)') : '');
    return v.map(one).join(' | ');
  }
  return one(v);
}
const sameVal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- Projeto ---------- */
const xmlText = s => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const META_RE = '<metadata\\s+(?:type="[^"]*"\\s+)?key="([^"]*)"\\s+value="([^"]*)"\\s*\\/>';
function parseObjects(xml) {
  const out = [];
  const re = /<object\b([^>]*)>([\s\S]*?)<\/object>/g;
  let m;
  while ((m = re.exec(xml))) {
    const mre = new RegExp(META_RE, 'g');
    let name = '', k;
    const overrides = new Set();
    while ((k = mre.exec(m[2]))) {
      if (k[1] === 'name' && !name) name = xmlText(k[2]);
      if (S[k[1]]) overrides.add(k[1]);
    }
    out.push({ id: (m[1].match(/\bid="([^"]*)"/) || [])[1] || '', name: name || 'Objeto ' + (out.length + 1), overrides: [...overrides] });
  }
  return out;
}
function stripOverrides(xml, keys) {
  const re = new RegExp('[ \\t]*' + META_RE + '[ \\t]*\\r?\\n?', 'g');
  return xml.replace(re, (all, k) => (keys.has(k) ? '' : all));
}
async function openProject(buf) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador ainda não consegue ler o 3MF. Atualize ou use uma versão recente do Chrome, Edge, Firefox ou Safari.');
  let zip;
  try { zip = openZip(buf); } catch (e) { throw new Error('O arquivo não abriu como 3MF (' + e.message + '). Ele pode ter vindo incompleto: baixe ou salve de novo e tente outra vez.'); }
  const cfgE = findEntry(zip, CFG_PATH);
  if (!cfgE) throw new Error('Este 3MF veio sem as configurações. Abra a peça no programa da sua impressora (Bambu Studio ou Creality Print), use Arquivo > Salvar projeto como e envie esse arquivo.');
  let cfg;
  try { cfg = JSON.parse(dec.decode(await readEntry(zip, cfgE))); } catch (_) { throw new Error('Não conseguimos ler as configurações deste projeto. Abra no programa da sua impressora, salve de novo e envie o novo arquivo.'); }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('Não conseguimos ler as configurações deste projeto. Abra no programa da sua impressora, salve de novo e envie o novo arquivo.');
  const msE = findEntry(zip, MS_PATH);
  const modelXml = msE ? dec.decode(await readEntry(zip, msE)) : '';
  let app = '';
  const mm = findEntry(zip, '3D/3dmodel.model');
  if (mm && mm.usize < 30e6) {
    const head = dec.decode((await readEntry(zip, mm)).subarray(0, 8000));
    const a = head.match(/name="Application">([^<]+)</);
    if (a) app = xmlText(a[1]);
  }
  // Pausa, troca de cor por altura ou camada variável: tudo isso está preso à altura de camada atual.
  const perLayer = findEntry(zip, 'Metadata/custom_gcode_per_layer.xml');
  const fixedLayers = zip.entries.some(e => /^Metadata\/(layer_heights_profile|layer_config_ranges)/.test(e.name))
    || !!perLayer && /<layer\b/.test(dec.decode(await readEntry(zip, perLayer)));
  const objects = parseObjects(modelXml);
  const png = async e => new Blob([await readEntry(zip, e)], { type: 'image/png' });
  const plateNo = e => Number((e.name.match(/^Metadata\/plate_(\d+)\.png$/) || [])[1]);
  const plateImgs = zip.entries.filter(plateNo).sort((a, b) => plateNo(a) - plateNo(b));
  // Peça em partes: a capa do projeto, quando existe, é a única imagem dela montada. Sem capa, vão todas as placas.
  const cover = (plateImgs.length > 1 || objects.length > 1) && findEntry(zip, 'Auxiliaries/.thumbnails/thumbnail_middle.png');
  const thumbs = await Promise.all((cover ? [cover] : plateImgs).map(png));
  return {
    zip, cfg, modelXml, app, fixedLayers, thumbs, objects,
    plates: (modelXml.match(/<plate>/g) || []).length,
    sliced: zip.entries.some(e => /^Metadata\/plate_\d+\.gcode$/.test(e.name))
  };
}
function detect(p) {
  const c = p.cfg;
  const nz = Array.isArray(c.nozzle_diameter) ? c.nozzle_diameter[0] : c.nozzle_diameter;
  return {
    // O Creality Print grava a linha SparkX sem a marca ("SPARKX i7").
    printer: String(c.printer_model || c.printer_settings_id || '').replace(/^SPARKX\b/i, 'Creality $&'),
    nozzle: nz ? String(Number(nz)) : '',
    types: Array.isArray(c.filament_type) ? c.filament_type : (c.filament_type ? [c.filament_type] : []),
    names: Array.isArray(c.filament_settings_id) ? c.filament_settings_id : [],
    colours: Array.isArray(c.filament_colour) ? c.filament_colour : []
  };
}

/* ---------- Bico da pessoa ---------- */
/** Nos perfis da Bambu estas chaves mudam com o bico. Com um bico diferente do arquivo, o número certo é o do perfil novo, que não temos aqui. */
const NOZZLE_KEYS = /^(layer_height|initial_layer_print_height|wall_loops|top_shell_layers|bottom_shell_layers|elefant_foot_compensation|support_top_z_distance|filament_max_volumetric_speed|default_acceleration|\w+_speed)$/;
const FAN_KEYS = /^(fan_|overhang_fan_)/;
/** p.nozzle é o bico escolhido pela pessoa; vazio ou igual ao do arquivo, nada muda. */
const otherNozzle = p => !!p.nozzle && !!detect(p).nozzle && p.nozzle !== detect(p).nozzle;
const byNozzle = (p, key) => otherNozzle(p) && NOZZLE_KEYS.test(key) && !FAN_KEYS.test(key);

/** p.material é o tipo de filamento escolhido pela pessoa; vazio ou igual ao do arquivo, nada muda. */
const otherMaterial = p => !!p.material && materials(p.cfg).length > 0 && materials(p.cfg).join() !== p.material;
/** Temperatura, mesa, ventoinha e vazão são do filamento: com outro, vale o perfil dele no Bambu Studio. */
const byMaterial = (p, key) => otherMaterial(p) && FILAMENT_KEYS.has(key);
/** Põe no projeto o perfil oficial da Bambu para p.material (table: materiais.json, feito por scripts/materiais.py).
    printer é a impressora escolhida. Na dúvida, devolve o projeto como veio, e vale o aviso de trocar no Bambu Studio. */
function swapFilament(p, table, printer) {
  if (!table || !otherMaterial(p)) return p;
  const c = p.cfg, d = detect(p), of = (model, nozzle) => table.impressoras[model]?.[nozzle];
  const wanted = of(printer || d.printer, p.nozzle || d.nozzle);
  if (wanted && !wanted[p.material]) return { ...p, noProfile: true };
  const name = of(d.printer, d.nozzle)?.[p.material], prof = table.perfis[name], n = asList(c.filament_settings_id).length;
  if (!wanted || !prof || !n || asList(c.nozzle_diameter).length !== 1 || asList(c.nozzle_volume_type).some(v => v !== 'Standard')) return p;
  // Material misturado ou de suporte: um perfil só para todos estragaria a combinação.
  if (materials(c).length !== 1 || asList(c.filament_is_support).some(v => String(v) === '1')) return p;
  if (asList(c.filament_type).length !== n) return p;
  const cfg = JSON.parse(JSON.stringify(c)), values = { ...table.base[p.material], ...prof.v }, times = v => Array.from({ length: n }, () => v).flat();
  for (const [k, v] of Object.entries(values)) {
    if (cfg[k] === undefined) continue; // versão antiga do Bambu Studio
    if (!Array.isArray(cfg[k])) return p;
    // Pode mudar de tamanho: há materiais com um valor por tipo de bico (normal, alto fluxo) e outros com um só.
    cfg[k] = times(k.startsWith('filament_dev_') && cfg[k].length === n ? v.slice(0, 1) : v);
  }
  if (cfg.filament_self_index !== undefined) cfg.filament_self_index = Array.from({ length: n }, (_, i) => values.filament_extruder_variant.map(() => String(i + 1))).flat();
  cfg.filament_settings_id = times([name]);
  if (cfg.filament_ids !== undefined) cfg.filament_ids = times([prof.id]);
  // Sem isto, o Bambu Studio leria os valores novos como mudança feita sobre o perfil antigo.
  for (const k of ['different_settings_to_system', 'inherits_group'])
    if (Array.isArray(cfg[k])) cfg[k] = cfg[k].map((v, i) => i >= 1 && i <= n ? '' : v);
  return { ...p, cfg, swapped: materials(c)[0] };
}

/** Placas da mesa: o nome que o Bambu Studio grava, a temperatura de cada uma e como mostramos. */
const PLATES = {
  'Textured PEI Plate': { key: 'textured_plate_temp', nome: 'Texturizada' },
  'High Temp Plate': { key: 'hot_plate_temp', nome: 'Lisa' },
  'Cool Plate': { key: 'cool_plate_temp', nome: 'Fria' },
  'Supertack Plate': { key: 'supertack_plate_temp', nome: 'SuperTack' },
  'Engineering Plate': { key: 'eng_plate_temp', nome: 'Engenharia' },
  'Epoxy Resin Plate': { key: 'epoxy_resin_plate_temp', nome: 'Epóxi' } // só na Creality
};
const PLATE_BED = /[ \t]*<metadata key="bed_type" value="[^"]*"\s*\/>[ \t]*\r?\n?/g;
/** Marca no projeto a placa que a pessoa usa (p.plate). Vale a temperatura que o filamento já traz para ela; se for 0,
    o Bambu Studio não deixa fatiar. Na dúvida, não mexe e avisa para escolher lá (plateManual). */
function swapPlate(p, table) {
  if (!PLATES[p.plate]) return p;
  const { cfg } = p, { key } = PLATES[p.plate], no = isCreality(p) ? [] : table && table.semPlaca[detect(p).printer];
  // Cada placa do projeto pode ter um tipo próprio, que valeria mais que a escolha.
  const modelXml = p.modelXml.replace(PLATE_BED, '');
  if (cfg.curr_bed_type === p.plate && modelXml === p.modelXml) return p;
  if (!cfg.curr_bed_type || !asList(cfg[key]).length || !asList(cfg[key + '_initial_layer']).length || !no || no.includes(p.plate)) return { ...p, plateManual: true };
  return { ...p, modelXml, cfg: { ...cfg, curr_bed_type: p.plate }, plateFrom: cfg.curr_bed_type };
}

/* ---------- Resumo para a IA ---------- */
const ASK = 'Preciso ajustar as configurações de um projeto 3MF antes de fatiar.';
/** O que o app aceita em cada chave deste projeto, para a IA não sugerir algo que seria recusado. */
function allowed(p, k) {
  const spec = S[k], v = asList(p.cfg[k]);
  if (byNozzle(p, k) || byMaterial(p, k) || p.fixedLayers && /^(layer_height|initial_layer_print_height)$/.test(k)) return 'não mudar';
  if (spec.type === 'bool') return '0 ou 1';
  if (spec.type === 'enum') return 'opções: ' + optionsOf(p, spec).join(', ');
  const each = v.map((_, i) => {
    try { const { min, max } = limitsFor(p, spec, i, v.length); return min + ' a ' + max; } catch (_) { return 'não mudar'; }
  });
  return each.every(x => x === each[0]) ? each[0] : each.join('; ');
}
/** found: o que o Fatiô descobriu sozinho ({ pieces, applied, warnings, rules }), para a IA somar em vez de recomeçar. */
function buildSummary(p, f, fileName, found) {
  const d = detect(p), L = [], prog = slicer(p);
  L.push(ASK);
  L.push('Programa: ' + prog);
  L.push('');
  // Vale a impressora do arquivo, a não ser que a pessoa tenha escolhido outra na tela.
  L.push('Impressora: ' + (f.printer || d.printer || 'não informada') + ' | bico ' + (p.nozzle || d.nozzle || '?') + ' mm');
  L.push('Pense nesta máquina: tamanho da mesa, se é aberta ou fechada, temperatura máxima do bico e da mesa, e o que este bico aguenta de detalhe e de vazão. Se a peça ou o filamento não combinar com ela, diga no "motivo" do ajuste mais próximo.');
  if (f.printer && d.printer && f.printer !== d.printer) L.push('Atenção: o arquivo foi feito para ' + d.printer + ' e o app não troca a impressora: a pessoa troca no ' + prog + ' e mantém os ajustes daqui. Os valores abaixo ainda são da ' + d.printer + '. Sugira só o que for bom e seguro na ' + f.printer + ', e não mude o que já serve nela.');
  if (otherNozzle(p)) L.push('Atenção: o arquivo foi feito para bico ' + d.nozzle + ' mm e a pessoa usa bico ' + p.nozzle + ' mm. O app não troca o bico: a pessoa troca no ' + prog + '. Alturas de camada, paredes, camadas do topo e da base, velocidades e vazão virão do perfil do bico novo: não mude essas chaves. Escolha o resto (temperatura, preenchimento, suporte, costura, ventoinha) pensando no bico ' + p.nozzle + ' mm.');
  if (otherMaterial(p)) L.push('Atenção: o arquivo foi feito com ' + materials(p.cfg).join(' e ') + ' e a pessoa vai imprimir tudo em ' + p.material + '. Temperaturas, ventoinha e vazão virão do perfil do filamento novo no ' + prog + ': não mude essas chaves. Sugira o resto pensando em ' + p.material + '.');
  if (p.swapped) L.push('Atenção: o arquivo foi feito com ' + p.swapped + ' e o app já trocou para ' + p.material + ', com o perfil genérico oficial da Bambu. As temperaturas, a ventoinha e a vazão abaixo já são de ' + p.material + ': ajuste para a marca, se ela recomendar outro valor.');
  L.push('Marca do filamento: ' + (f.brand === 'Outros' ? 'não listada (use um perfil genérico e conservador)' : f.brand));
  L.push('Uso da peça: ' + f.use);
  const plate = p.plate || p.cfg.curr_bed_type;
  if (plate) L.push('Mesa em uso: ' + plate + ' (só a temperatura desta mesa vale' + (PLATES[plate] ? ': ' + PLATES[plate].key + ' e ' + PLATES[plate].key + '_initial_layer' : '') + ')');
  L.push('');
  L.push('Projeto: ' + (fileName || 'sem nome') + (p.app ? ' | ' + p.app : '') + ' | ' + (p.plates || 1) + ' placa(s) | ' + p.objects.length + ' objeto(s)');
  if (p.objects.length) L.push('Objetos: ' + p.objects.slice(0, 12).map(o => o.name).join(', ') + (p.objects.length > 12 ? ' ...' : ''));
  if (d.types.length) L.push('Filamentos no projeto (' + d.types.length + '): ' + d.types.map((t, i) => t + (d.colours[i] ? ' ' + d.colours[i] : '')).join(', '));
  const ov = p.objects.filter(o => o.overrides.length);
  if (ov.length) L.push('Objetos com ajuste próprio: ' + ov.map(o => o.name + ' (' + o.overrides.join(', ') + ')').join('; '));
  L.push('');
  if (found) {
    if (found.pieces && found.pieces.length) {
      L.push('Medidas das peças, na posição em que estão na mesa:');
      for (const x of found.pieces.slice(0, 12)) {
        const name = (p.objects.find(o => o.id === x.id) || {}).name || 'peça';
        L.push('- ' + name + ': altura ' + x.altura.toFixed(1) + ' mm; apoio na mesa ' + (x.base / 100).toFixed(1) + ' cm²; área no ar sem apoio ' + (x.suporte / 100).toFixed(1)
          + ' cm²; topo plano ' + (x.topoPlano / 100).toFixed(1) + ' cm²; superfície curva ' + Math.round(x.curvo * 100) + '%');
      }
      if (found.pieces.length > 12) L.push('- e mais ' + (found.pieces.length - 12) + ' peça(s)');
      L.push('');
    }
    if (found.applied.length) {
      L.push('Ajustes que o Fatiô já fez pela forma e pelo uso da peça (já estão nos valores abaixo):');
      for (const r of found.applied) L.push('- ' + r.key + ': ' + fmtVal(r.spec, r.before) + ' -> ' + fmtVal(r.spec, r.after) + ' (' + r.reason + ')');
      L.push('');
    }
    L.push('Regras que o Fatiô segue sozinho:');
    for (const r of found.rules) L.push('- ' + r);
    L.push('');
    if (found.warnings.length) {
      L.push('Avisos do Fatiô:');
      for (const w of found.warnings) L.push('- ' + w);
      L.push('');
    }
  }
  L.push('Configurações atuais (chave = valor | o que o app aceita neste projeto; fora disso ele recusa):');
  for (const g of GROUPS) {
    const keys = Object.keys(S).filter(k => S[k].group === g && k in p.cfg);
    if (!keys.length) continue;
    L.push('# ' + g);
    for (const k of keys) {
      const v = p.cfg[k];
      L.push(k + ' = ' + (!Array.isArray(v) ? v : FILAMENT_KEYS.has(k) ? '[' + v.join(', ') + '] (por filamento)' : v.length > 1 ? '[' + v.join(', ') + '] (por bico)' : v[0]) + ' | ' + allowed(p, k));
    }
  }
  L.push('');
  L.push('O que fazer: some o seu conhecimento ao que o Fatiô já fez. Mantenha os ajustes dele e só mude um deles se tiver motivo forte, explicado no "motivo". A pessoa vai ver as suas sugestões e as dele numa lista só e escolher o que fica.');
  L.push('Olhe principalmente o que ele não cobre: temperatura do bico e da mesa, ventoinha, velocidades, vazão, costura e detalhes do suporte.');
  L.push('Antes de responder, pesquise na internet a recomendação atual do fabricante para este filamento e da ' + (brandOf(f.printer || d.printer) || 'marca') + ' para esta impressora. No "motivo", escreva uma frase curta, em português simples, para quem está começando, e diga de onde veio o número. Se não conseguir pesquisar ou não achar, diga isso e seja conservador.');
  if (p.fixedLayers) L.push('Não mude layer_height nem initial_layer_print_height: o projeto tem pausa, troca de cor ou camada própria presa à altura atual.');
  L.push('Responda SOMENTE com um bloco de código JSON neste formato:');
  L.push('{"resumo":"uma frase","alteracoes":[{"chave":"layer_height","valor":"0.16","motivo":"explicação curta"}]}');
  L.push('Regras: use apenas chaves da lista acima; mantenha o mesmo formato de valor (ex.: "15%" para densidade); ' + (materials(p.cfg).length > 1
    ? 'o projeto mistura materiais: numa chave por filamento, mande uma lista com um valor para cada filamento, na ordem acima;'
    : 'numa chave por filamento, um valor único vale para todos os filamentos;') + ' liste só o que realmente deve mudar.');
  return L.join('\n');
}

/* ---------- Resposta da IA ---------- */
function extractJson(text) {
  const t = String(text || '').trim();
  if (!t) throw new Error('Primeiro, cole a resposta da sua IA.');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (t.startsWith(ASK) && !fence) throw new Error('Este texto é o pedido, não a resposta. Cole o pedido na sua IA, copie o que ela responder e volte aqui.');
  const s = fence ? fence[1].trim() : t;
  try { return JSON.parse(s); } catch (_) { /* tenta recortar */ }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('Não encontramos os ajustes neste texto. Copie a resposta inteira da IA, com o bloco de código (JSON).');
  try { return JSON.parse(s.slice(a, b + 1)); } catch (_) { throw new Error('A resposta veio com um erro de formato. Peça à sua IA para responder de novo, só com o bloco de código (JSON).'); }
}
function evaluateChanges(p, data) {
  const list = Array.isArray(data) ? data : (data && (data.alteracoes || data.changes));
  if (!Array.isArray(list)) throw new Error('A resposta veio sem a lista de ajustes. Peça à sua IA para responder de novo, no formato do pedido.');
  const seen = new Set();
  return list.map(it => {
    const key = String((it && (it.chave ?? it.key)) ?? '').trim();
    const spec = S[key];
    const r = { key, spec, reason: String((it && (it.motivo ?? it.reason)) ?? ''), before: p.cfg[key], after: null, status: 'bad', msg: '', conflicts: [] };
    if (!key) { r.msg = 'A IA não disse qual configuração mudar.'; return r; }
    if (!spec) { r.msg = 'Não está entre as configurações que mudamos com segurança.'; return r; }
    if (!(key in p.cfg)) { r.msg = 'Esta configuração não existe neste projeto.'; return r; }
    if (p.fixedLayers && (key === 'layer_height' || key === 'initial_layer_print_height')) { r.msg = 'O projeto tem altura própria, pausa ou troca de cor presa à camada atual: mudar aqui tiraria do lugar.'; return r; }
    if (byMaterial(p, key)) { r.msg = 'Depende do filamento: vale o padrão do ' + slicer(p) + ' para o seu.'; return r; }
    if (byNozzle(p, key)) { r.msg = 'Depende do bico: vale o padrão do ' + slicer(p) + ' para o seu.'; return r; }
    const raw = it.valor ?? it.value;
    if (raw === undefined || raw === null) { r.msg = 'A IA não disse o valor.'; return r; }
    try { r.after = coerce(spec, raw, p); } catch (e) { r.msg = e.message; return r; }
    if (seen.has(key)) { r.msg = 'Veio repetida na resposta: vale a primeira.'; return r; }
    seen.add(key);
    const wasNum = x => typeof x === 'number';
    if (Array.isArray(r.before) ? wasNum(r.before[0]) : wasNum(r.before)) {
      r.after = Array.isArray(r.after) ? r.after.map(Number) : Number(r.after);
    }
    r.status = sameVal(r.after, r.before) ? 'same' : 'change';
    if (r.status === 'change') r.conflicts = p.objects.filter(o => o.overrides.includes(key)).map(o => o.name);
    return r;
  });
}
/* Chaves que ficam no perfil de filamento (s_Preset_filament_options do Bambu Studio). As demais que o app
   altera ficam no perfil de processo; nenhuma fica no perfil da impressora. */
const FILAMENT_KEYS = new Set([
  'nozzle_temperature', 'nozzle_temperature_initial_layer', 'hot_plate_temp', 'hot_plate_temp_initial_layer',
  'textured_plate_temp', 'textured_plate_temp_initial_layer', 'cool_plate_temp', 'cool_plate_temp_initial_layer',
  'eng_plate_temp', 'eng_plate_temp_initial_layer', 'supertack_plate_temp', 'supertack_plate_temp_initial_layer',
  'epoxy_resin_plate_temp', 'epoxy_resin_plate_temp_initial_layer', 'fan_min_speed', 'fan_max_speed', 'overhang_fan_speed',
  'close_fan_the_first_x_layers', 'slow_down_layer_time', 'filament_max_volumetric_speed'
]);
/* Ao abrir o projeto, o Bambu Studio volta ao valor do perfil do sistema toda chave que não estiver listada em
   different_settings_to_system. A lista tem uma posição para o processo (0), uma por filamento (1..n) e uma
   para a impressora (n+1); cada posição traz as chaves separadas por ";". */
function markDifferent(cfg, keys) {
  const nFil = Array.isArray(cfg.filament_settings_id) && cfg.filament_settings_id.length ? cfg.filament_settings_id.length : 1;
  const list = Array.isArray(cfg.different_settings_to_system) ? cfg.different_settings_to_system.map(v => String(v ?? '')) : [];
  while (list.length < nFil + 2) list.push('');
  const add = (i, k) => {
    const set = new Set(list[i].split(';').map(x => x.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean));
    set.add(k);
    list[i] = [...set].join(';');
  };
  keys.forEach(k => {
    if (FILAMENT_KEYS.has(k)) for (let i = 1; i <= nFil; i++) add(i, k);
    else add(0, k);
  });
  cfg.different_settings_to_system = list;
}
/** O projeto com os ajustes já valendo, para ajustar mais por cima. */
function applyChanges(p, accepted) {
  const cfg = JSON.parse(JSON.stringify(p.cfg));
  accepted.forEach(c => { cfg[c.key] = c.after; });
  markDifferent(cfg, accepted.map(c => c.key));
  return { ...p, cfg };
}
async function buildModified(p, accepted, opts) {
  const o = opts || {};
  const { cfg } = applyChanges(p, accepted);
  const rep = new Map();
  rep.set(CFG_PATH, JSON.stringify(cfg, null, 4));
  let modelXml = p.modelXml;
  if (o.removeOverrides) modelXml = stripOverrides(modelXml, new Set(accepted.map(c => c.key)));
  // O G-code antigo não tem os ajustes: sai do arquivo para ninguém imprimir a versão velha sem querer.
  modelXml = modelXml.replace(/(key="gcode_file"\s+value=")[^"]*"/g, '$1"');
  if (modelXml !== p.modelXml || p.plateFrom) rep.set(MS_PATH, modelXml);
  const sliceE = findEntry(p.zip, SLICE_PATH);
  if (sliceE) rep.set(SLICE_PATH, dec.decode(await readEntry(p.zip, sliceE)).replace(/[ \t]*<plate>[\s\S]*?<\/plate>[ \t]*\r?\n?/g, ''));
  const items = [];
  for (const e of p.zip.entries) {
    if (OLD_SLICE.test(e.name)) continue;
    if (rep.has(e.name)) items.push(await newItem(e.nameBytes, rep.get(e.name), e));
    else items.push({ nameBytes: e.nameBytes, flags: e.flags & 0x0800, method: e.method, time: e.time, date: e.date, crc: e.crc, csize: e.csize, usize: e.usize, data: rawData(p.zip, e) });
  }
  return new Blob(writeZip(items), { type: 'model/3mf' });
}
/* ---------- Projeto de exemplo (demonstração, sem geometria) ---------- */
async function makeExample() {
  const cfg = {
    printer_model: 'Bambu Lab A1', printer_settings_id: 'Bambu Lab A1 0.4 nozzle', nozzle_diameter: ['0.4'],
    filament_type: ['PLA', 'PLA', 'PLA', 'PLA'], filament_settings_id: ['Multifila PLA', 'Multifila PLA', 'Multifila PLA', 'Multifila PLA'],
    filament_colour: ['#FFFFFF', '#1A1A1A', '#D8452E', '#2F6DB5'],
    min_layer_height: ['0.08'], max_layer_height: ['0.28'], curr_bed_type: 'Textured PEI Plate',
    layer_height: '0.2', initial_layer_print_height: '0.2', wall_loops: '2', top_shell_layers: '5', bottom_shell_layers: '3',
    sparse_infill_density: '15%', sparse_infill_pattern: 'grid', top_one_wall_type: 'all top', enable_support: '0', support_type: 'normal(auto)', support_threshold_angle: '30',
    brim_type: 'auto_brim', brim_width: '5', initial_layer_speed: '50', outer_wall_speed: '200', inner_wall_speed: '300', sparse_infill_speed: '270',
    nozzle_temperature: ['220', '220', '220', '220'], nozzle_temperature_initial_layer: ['220', '220', '220', '220'],
    nozzle_temperature_range_low: ['190', '190', '190', '190'], nozzle_temperature_range_high: ['240', '240', '240', '240'],
    textured_plate_temp: ['55', '55', '55', '55'], hot_plate_temp: ['55', '55', '55', '55'],
    fan_min_speed: ['100', '100', '100', '100'], overhang_fan_speed: ['100', '100', '100', '100'],
    enable_prime_tower: '1', prime_tower_width: '35',
    // Como num projeto real: processo, 4 filamentos e impressora.
    different_settings_to_system: ['enable_support', '', '', '', '', '']
  };
  // Peça simples de caixas: base, encosto e uma aba sem apoio, para o exemplo ter o que ajustar.
  const boxes = [[0, 0, 0, 70, 60, 5], [0, 40, 5, 70, 46, 80], [0, 15, 74, 70, 40, 80]];
  const vs = [], ts = [];
  boxes.forEach(([a, b, c, d, e, f], n) => {
    for (const z of [c, f]) for (const [x, y] of [[a, b], [d, b], [d, e], [a, e]]) vs.push('<vertex x="' + x + '" y="' + y + '" z="' + z + '"/>');
    for (const t of [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]])
      ts.push('<triangle v1="' + (t[0] + n * 8) + '" v2="' + (t[1] + n * 8) + '" v3="' + (t[2] + n * 8) + '"/>');
  });
  const model = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter"><metadata name="Application">BambuStudio-02.00.00</metadata><resources><object id="2" type="model"><mesh><vertices>' + vs.join('') + '</vertices><triangles>' + ts.join('') + '</triangles></mesh></object></resources><build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 90 90 0" printable="1"/></build></model>';
  const ms = '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <object id="2">\n    <metadata key="name" value="Suporte de celular"/>\n    <metadata key="wall_loops" value="3"/>\n  </object>\n  <plate>\n    <metadata key="plater_id" value="1"/>\n  </plate>\n</config>\n';
  const files = [['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'], ['3D/3dmodel.model', model], [CFG_PATH, JSON.stringify(cfg, null, 4)], [MS_PATH, ms]];
  const items = [];
  for (const [n, t] of files) items.push(await newItem(enc.encode(n), t, null));
  return await new Blob(writeZip(items)).arrayBuffer();
}

export { brandOf, otherBrand, slicer, otherNozzle, otherMaterial, swapFilament, swapPlate, PLATES, openZip, readEntry, openProject, detect, buildSummary, extractJson, evaluateChanges, applyChanges, buildModified, makeExample, fmtVal, GROUPS };
