// Modo automático: escolhe os ajustes pela forma da peça e pelo uso, sem IA e sem servidor.
// Toda sugestão passa pelo mesmo filtro da resposta da IA (evaluateChanges): os limites são os do projeto.
import { detect, evaluateChanges, otherMaterial, otherNozzle, PLATES, slicer } from './threemf.js';

/** Usos da tela, com o nome que vai no resumo para a IA. */
const USES = [
  { id: 'decorar', label: 'Decorar', summary: 'Decorativa ou visual' },
  { id: 'chaveiro', label: 'Chaveiro', summary: 'Chaveiro: peça pequena, que balança, bate e é puxada pela argola' },
  { id: 'dia', label: 'Usar no dia a dia', summary: 'Funcional, uso leve' },
  { id: 'forca', label: 'Aguentar força', summary: 'Funcional, com esforço mecânico' },
  { id: 'calor', label: 'Ficar no sol ou calor', summary: 'Vai ficar no sol ou no calor: o material precisa aguentar sem entortar' },
  { id: 'outro', label: 'Outro', summary: '' }, // a pessoa escreve; o texto dela vai no pedido
];

/** As regras de autoAdjust em texto, para a IA. Mudou um número lá, mude aqui. */
const RULES = [
  'Suporte: liga quando a peça tem parte no ar passando de 30° sem apoio.',
  'Borda na base: 5 mm, por fora, quando a peça é alta e apoia pouco.',
  'Primeira camada: no máximo 30 mm/s quando a base é pequena (menos de 5 cm²).',
  'Altura de camada: 40% do bico em peça com curvas, para decorar ou chaveiro.',
  'Paredes, no mínimo: 2 para decorar, 3 para o dia a dia, sol ou calor, 4 para chaveiro (a argola quebra primeiro) ou aguentar força.',
  'Sol ou calor: avisa quando o material é PLA, que entorta. Não troca o material sozinho.',
  'Uso escrito pela pessoa: segue as regras do dia a dia. Leia o texto dela e corrija o que não combinar.',
  'Preenchimento: 15% para decorar, pelo menos 15% no dia a dia, em chaveiro e no sol ou calor, e 25% para força; padrão gyroid em todos, menos para decorar.',
  'Topo: pelo menos 0,8 mm de espessura. Topo liso (ironing) só em peça de PLA para decorar com topo plano grande.',
  'Temperatura do bico: volta para a faixa do filamento quando está fora.',
  'Ele só melhora: não diminui parede nem desliga suporte. Não vira a peça, só avisa.',
];

const list = v => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const num = v => parseFloat(list(v)[0]);

const model = v => String(v || '').replace(/\s+\d\.\d+ nozzle.*$/, '').trim();

/** pieces é o resultado de analyze(), ou null quando não deu para medir a peça. printer é a impressora da pessoa, se não for a do arquivo. */
function autoAdjust(p, use, pieces, printer) {
  if (use === 'outro') use = 'dia'; // o Fatiô não interpreta o texto: fica no meio-termo firme, e a IA lê o resto
  const c = p.cfg, out = [], warnings = [], prog = slicer(p), creality = prog === 'Creality Print';
  const add = (chave, valor, titulo, motivo) => { if (chave in c) out.push({ chave, valor, titulo, motivo }); };
  const nozzle = num(c.nozzle_diameter) || 0.4, looks = use === 'decorar' || use === 'chaveiro';
  const madeWith = [...new Set(list(c.filament_type).map(String))], newMaterial = otherMaterial(p) ? p.material : '';
  const types = newMaterial ? [newMaterial] : madeWith;
  const own = (piece, key) => p.objects.some(o => o.id === piece.id && o.overrides.includes(key));

  if (pieces) {
    const air = pieces.filter(x => x.suporte > 0 && !own(x, 'enable_support'));
    if (air.length && String(c.enable_support) !== '1') {
      add('enable_support', 1, 'Suporte onde a peça fica no ar', 'Tem parte sem nada embaixo. Sem suporte, o plástico cai ali.');
      if (/manual/.test(String(c.support_type))) add('support_type', 'tree(auto)', 'Suporte colocado sozinho', 'O ' + prog + ' acha os lugares certos, você não precisa pintar.');
    } else if (air.length && /manual/.test(String(c.support_type))) {
      warnings.push('O suporte deste projeto foi marcado à mão. Confira no ' + prog + ' se ele cobre as partes que ficam no ar.');
    }
    // Alta e com pouco apoio: a borda extra segura a peça até o fim.
    const slim = pieces.filter(x => x.altura > 15 && x.altura > 4 * Math.sqrt(x.base) && !own(x, 'brim_type'));
    if (slim.length && ['auto_brim', 'no_brim'].includes(String(c.brim_type))) {
      add('brim_type', 'outer_only', 'Borda extra na base', 'A peça é alta e apoia pouco na mesa. A borda segura e sai com a mão depois.');
      if (num(c.brim_width) < 5) add('brim_width', 5, 'Largura da borda', 'Precisa de 5 mm para segurar bem.');
    }
    // Com pausa ou troca de cor por altura não sugere virar: a pausa cairia no lugar errado.
    const turn = p.fixedLayers ? [] : pieces.filter(x => x.virar);
    for (const x of turn) {
      const name = pieces.length > 1 && (p.objects.find(o => o.id === x.id) || {}).name;
      warnings.push((name ? '"' + name + '"' : 'Esta peça') + ' imprime melhor ' + (x.virar === 'invertida' ? 'de cabeça para baixo' : 'apoiada em outro lado, mais plano') + ': encosta mais na mesa e fica com menos partes no ar. Vire no ' + prog + '.');
    }
    if (pieces.some(x => x.base < 20 && !turn.includes(x))) warnings.push('A peça quase não encosta na mesa nesta posição. Vire no ' + prog + ' para apoiar o lado mais plano.');
    if (pieces.some(x => x.base < 500) && num(c.initial_layer_speed) > 30) add('initial_layer_speed', 30, 'Primeira camada mais lenta', 'A base é pequena. Devagar, ela gruda melhor na mesa.');
    // 40% do bico é a camada "fina" padrão da Bambu (0,16 no bico 0.4). Só ajuda em superfície curva.
    const fine = +(nozzle * 0.4).toFixed(2);
    if (looks && pieces.some(x => x.curvo > 0.15) && num(c.layer_height) > fine) add('layer_height', fine, 'Camadas mais finas', 'A peça tem curvas. Assim os degraus aparecem menos, mas demora mais.');
    if (use === 'decorar' && types.length === 1 && types[0] === 'PLA' && pieces.some(x => x.topoPlano > 500) && c.ironing_type === 'no ironing')
      add('ironing_type', 'topmost', 'Topo alisado', 'O bico passa de novo no topo plano e tira os riscos. Demora mais.');
  } else {
    warnings.push('Não conseguimos medir o formato da peça. Confira no ' + prog + ' se ela precisa de suporte.');
  }

  const walls = { decorar: 2, chaveiro: 4, dia: 3, forca: 4, calor: 3 }[use];
  if (num(c.wall_loops) < walls) add('wall_loops', walls, 'Paredes mais grossas', use === 'forca' ? 'É a parede que mais segura a força.' : use === 'chaveiro' ? 'A argola é o primeiro lugar que quebra. Com mais parede, ela aguenta.' : 'Deixa a peça mais firme e esconde o preenchimento.');
  const fill = num(c.sparse_infill_density);
  if (use === 'forca' && fill < 25) add('sparse_infill_density', 25, 'Mais preenchimento', 'Ajuda a peça a não amassar.');
  else if (use !== 'decorar' && fill < 15) add('sparse_infill_density', 15, 'Mais preenchimento', 'Deixa a peça mais firme no uso.');
  else if (use === 'decorar' && fill > 15 && fill <= 50) add('sparse_infill_density', 15, 'Menos preenchimento', 'É decoração. Gasta menos filamento e termina antes.');
  if (use !== 'decorar' && ['grid', 'line', 'lightning'].includes(c.sparse_infill_pattern)) add('sparse_infill_pattern', 'gyroid', 'Preenchimento em ondas', 'Segura a força em todas as direções.');
  // Topo com menos de 0,8 mm afunda entre as linhas do preenchimento.
  const top = Math.ceil(0.8 / (Number((out.find(x => x.chave === 'layer_height') || {}).valor) || num(c.layer_height) || 0.2) - 1e-6);
  if (fill > 0 && num(c.top_shell_layers) > 0 && num(c.top_shell_layers) < top) add('top_shell_layers', top, 'Topo mais fechado', 'Evita buracos e ondas na parte de cima.');

  // Temperatura fora da faixa do filamento volta para o limite mais perto.
  for (const key of ['nozzle_temperature', 'nozzle_temperature_initial_layer']) {
    const now = list(c[key]).map(Number), self = list(c.filament_self_index), lo = list(c.nozzle_temperature_range_low).map(Number), hi = list(c.nozzle_temperature_range_high).map(Number);
    const fixed = now.map((t, i) => { const f = self.length === now.length ? Number(self[i]) - 1 : i; return lo[f] > 0 && hi[f] > lo[f] ? Math.min(hi[f], Math.max(lo[f], t)) : t; });
    if (fixed.some((t, i) => t !== now[i])) add(key, fixed, key === 'nozzle_temperature' ? 'Temperatura do filamento corrigida' : 'Temperatura da primeira camada corrigida', 'Estava fora da faixa que o filamento aceita.');
  }
  const plate = PLATES[p.plate || c.curr_bed_type], cold = x => list(c[x.key]).some(t => Number(t) === 0);
  if (plate && !newMaterial && cold(plate)) {
    const good = Object.keys(PLATES).filter(n => list(c[PLATES[n].key]).length && !cold(PLATES[n]) && !(p.noPlates || []).includes(n)).map(n => PLATES[n].nome);
    warnings.push('A placa ' + plate.nome + ' não é indicada para ' + (types.join(' e ') || 'este filamento') + ', e o ' + prog + ' pode não deixar fatiar.' + (good.length ? ' Use uma destas: ' + good.join(', ') + '.' : ''));
  }
  if (use === 'calor' && types.some(t => /^PLA/.test(t))) warnings.push('PLA entorta no sol e no calor, como dentro do carro. Prefira PETG ou, em impressora fechada, ASA.');
  if (types.some(t => /^(ABS|ASA|PC|PA)\b/.test(t)) && /\b(A1|A1 mini|P1P|A2L|Ender-3 V3( SE| KE)?|K1 SE|Hi)$/.test(model(printer || c.printer_model))) warnings.push(types.join(' e ') + ' costuma empenar em impressora aberta. O ideal é uma impressora fechada.');
  if (p.fixedLayers && looks) warnings.push('O projeto tem altura de camada própria, pausa ou troca de cor por altura. Por isso não mexemos nas camadas.');

  const items = evaluateChanges(p, out)
    .map((r, i) => ({ ...r, title: out[i].titulo }))
    // Se todas as peças têm valor próprio nesta chave, a mudança não teria efeito nenhum.
    .filter(r => r.status === 'change' && !(p.objects.length && r.conflicts.length === p.objects.length));
  // Ao trocar a impressora, o Bambu Studio pergunta o que fazer com os valores alterados: descartar perderia os ajustes.
  const made = model(c.printer_model || c.printer_settings_id);
  const newPrinter = printer && made && model(printer) !== made ? model(printer) : '', newNozzle = otherNozzle(p) ? p.nozzle : '';
  const mm = v => String(+Number(v).toFixed(2)).replace('.', ',');
  const swapMachine = newPrinter || newNozzle
    ? 'Este arquivo foi feito para ' + [newPrinter && 'a ' + made, newNozzle && 'bico ' + mm(detect(p).nozzle)].filter(Boolean).join(' com ')
      + '. No ' + prog + ', troque ' + [newPrinter && 'a impressora para a ' + newPrinter, newNozzle && 'o bico para ' + mm(newNozzle)].filter(Boolean).join(' e ')
      + ' antes de fatiar' + (items.length ? ' e escolha "' + (creality ? 'Transferir' : 'Usar valor modificado') + '" para manter os ajustes.' : '.')
      // 20% a 70% do bico: é a faixa dos perfis de máquina da Bambu, do 0.2 ao 0.8.
      + (newNozzle ? ' Depois, confira se a altura de camada ficou entre ' + mm(newNozzle * 0.2) + ' e ' + mm(newNozzle * 0.7) + ' mm.' : '')
    : '';
  // Aqui é o contrário da impressora: manter os valores modificados levaria a temperatura do filamento antigo para o novo.
  const swapMaterial = p.noProfile
    ? 'A Bambu não tem perfil de ' + newMaterial + ' para a sua impressora com esse bico, então deixamos o filamento como estava. Confira se ela aceita esse material antes de imprimir.'
    : newMaterial
    ? (swapMachine ? 'Troque também o filamento' : 'Este arquivo foi feito para ' + madeWith.join(' e ') + '. No ' + prog + ', troque o filamento') + ' para ' + newMaterial
      + (swapMachine ? '' : ' antes de fatiar') + ': a temperatura vem dele. Se aparecer uma pergunta nessa troca, escolha "' + (creality ? 'Descartar' : 'Descartar valor modificado') + '".'
    : '';
  // Ao trocar a impressora lá, a placa pode voltar para a última usada nela.
  const swapPlateMsg = p.plate && (p.plateManual || newPrinter)
    ? (p.plateManual ? 'No ' + prog + ', escolha a placa ' + PLATES[p.plate].nome : 'Confira também se a placa continua ' + PLATES[p.plate].nome) + ' (' + p.plate + ')' + ' antes de fatiar.'
    : '';
  const swap = [swapMachine, swapMaterial, swapPlateMsg].filter(Boolean).join(' ');
  return { items, warnings, swap };
}

/** Marca as sugestões da IA que tirariam uma proteção que a medida da peça pede. Elas chegam desmarcadas (risky). */
function guardAi(changes, applied, pieces) {
  const air = (pieces || []).some(x => x.suporte > 0);
  return changes.map(r => {
    if (r.status !== 'change') return r;
    if (air && (r.key === 'enable_support' ? String(r.after) === '0' : r.key === 'support_type' && /manual/.test(String(r.after)) && !/manual/.test(String(r.before))))
      return { ...r, risky: true, msg: 'A peça tem parte no ar. Sem o suporte automático, ela pode cair.' };
    if (r.key.startsWith('brim_') && applied.some(a => a.key === r.key) && (r.key === 'brim_type' ? r.after !== 'outer_and_inner' : num(r.after) < num(r.before)))
      return { ...r, risky: true, msg: 'A peça é alta e apoia pouco na mesa. Sem essa borda, ela pode soltar.' };
    return r;
  });
}

/** Uma lista só, com o que veio do Fatiô e o que veio da IA. Uma linha por chave; before é sempre o valor do arquivo.
 *  ai é a resposta avaliada sobre o projeto com todos os ajustes de auto, já passada por guardAi. */
function joinChanges(p, auto, ai) {
  const rows = auto.map(a => ({ ...a, from: 'fatio', on: true }));
  for (const r of ai) {
    if (r.status !== 'change') continue;
    const i = rows.findIndex(x => x.key === r.key);
    if (i < 0) { rows.push({ ...r, title: r.spec.label, from: 'ia', on: !r.risky }); continue; }
    // Discordou do Fatiô: vale a da IA, menos quando ela tira uma proteção ou só quer deixar como estava.
    if (r.risky) rows[i] = { ...rows[i], msg: 'Sua IA sugeriu tirar. ' + r.msg };
    else if (JSON.stringify(r.after) === JSON.stringify(p.cfg[r.key])) rows[i] = { ...rows[i], on: false, msg: 'Sua IA prefere deixar como estava. ' + r.reason };
    else rows[i] = { ...r, title: rows[i].title, before: p.cfg[r.key], from: 'ia', on: true };
  }
  return rows;
}

export { autoAdjust, guardAi, joinChanges, USES, RULES };
