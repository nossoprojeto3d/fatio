import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { openProject, makeExample, buildModified, applyChanges, evaluateChanges, buildSummary, swapFilament, swapPlate } from "../src/lib/threemf.js"
import { analyze } from "../src/lib/analise.js"
import { autoAdjust, guardAi, joinChanges, RULES } from "../src/lib/automatico.js"

/* Monta um 3MF só com caixas, trocando a geometria do exemplo. */
const caixas = async (boxes, transform = "1 0 0 0 1 0 0 0 1 0 0 0") => {
  const vs = [], ts = []
  boxes.forEach(([a, b, c, d, e, f], n) => {
    for (const z of [c, f]) for (const [x, y] of [[a, b], [d, b], [d, e], [a, e]]) vs.push(`<vertex x="${x}" y="${y}" z="${z}"/>`)
    for (const t of [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]])
      ts.push(`<triangle v1="${t[0] + n * 8}" v2="${t[1] + n * 8}" v3="${t[2] + n * 8}"/>`)
  })
  const xml = new TextEncoder().encode(`<model><resources><object id="2"><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object></resources><build><item objectid="2" transform="${transform}"/></build></model>`)
  const name = new TextEncoder().encode("3D/3dmodel.model")
  const local = new Uint8Array(30 + name.length), cd = new Uint8Array(46 + name.length), fim = new Uint8Array(22)
  const l = new DataView(local.buffer), c = new DataView(cd.buffer), f = new DataView(fim.buffer)
  l.setUint32(0, 0x04034b50, true); l.setUint16(26, name.length, true); local.set(name, 30)
  c.setUint32(0, 0x02014b50, true); c.setUint32(20, xml.length, true); c.setUint32(24, xml.length, true); c.setUint16(28, name.length, true); cd.set(name, 46)
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, 1, true); f.setUint16(10, 1, true); f.setUint32(12, cd.length, true); f.setUint32(16, local.length + xml.length, true)
  return new Uint8Array(await new Blob([local, xml, cd, fim]).arrayBuffer())
}
const perto = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} não está perto de ${b}`)

test("mede altura e apoio de um cubo", async () => {
  const [r] = await analyze(await caixas([[0, 0, 0, 20, 20, 20]]))
  assert.equal(r.altura, 20)
  perto(r.base, 400, 25)
  assert.equal(r.suporte, 0)
})

test("aba no ar pede suporte; vão curto entre dois apoios, não", async () => {
  const [aba] = await analyze(await caixas([[0, 0, 0, 5, 20, 30], [5, 0, 25, 25, 20, 30]]))
  perto(aba.suporte, 400, 40)
  const [ponte] = await analyze(await caixas([[0, 0, 0, 5, 20, 30], [13, 0, 0, 18, 20, 30], [5, 0, 25, 13, 20, 30]]))
  assert.equal(ponte.suporte, 0)
  const [longa] = await analyze(await caixas([[0, 0, 0, 5, 20, 30], [45, 0, 0, 50, 20, 30], [5, 0, 25, 45, 20, 30]]))
  assert.ok(longa.suporte > 500)
})

test("bolso fechado por dentro não pede suporte", async () => {
  const [r] = await analyze(await caixas([[0, 0, 0, 40, 40, 3], [0, 0, 3, 5, 40, 10], [35, 0, 3, 40, 40, 10], [5, 0, 3, 35, 5, 10], [5, 35, 3, 35, 40, 10], [0, 0, 10, 40, 40, 13]]))
  assert.equal(r.suporte, 0)
})

test("a posição na mesa conta: o T de pé precisa de suporte, virado não", async () => {
  const T = [[0, 0, 20, 40, 10, 25], [17, 0, 0, 23, 10, 20]]
  assert.ok((await analyze(await caixas(T)))[0].suporte > 200)
  assert.equal((await analyze(await caixas(T, "1 0 0 0 -1 0 0 0 -1 0 0 0")))[0].suporte, 0)
})

test("avisa quando a peça imprime melhor virada, e só quando o ganho é claro", async () => {
  const mesa = [[0, 0, 20, 40, 40, 25], [15, 15, 0, 25, 25, 20]]
  const [r] = await analyze(await caixas(mesa))
  assert.equal(r.virar, "invertida")
  assert.equal((await analyze(await caixas(mesa, "1 0 0 0 -1 0 0 0 -1 0 0 0")))[0].virar, "")
  assert.equal((await analyze(await caixas(mesa, "1 0 0 0 0 1 0 -1 0 0 0 0")))[0].virar, "outro")
  // Vara fina com aba: nenhum lado apoia bem, então não sugere.
  assert.equal((await analyze(await caixas([[0, 0, 0, 4, 4, 60], [4, 0, 50, 44, 4, 53]])))[0].virar, "")
  const { p } = await exemplo()
  assert.match(autoAdjust(p, "dia", [r]).warnings.join(), /de cabeça para baixo/)
  p.fixedLayers = true
  assert.doesNotMatch(autoAdjust(p, "dia", [r]).warnings.join(), /cabeça/)
})

const exemplo = async (cfg = {}) => {
  const buf = await makeExample(), p = await openProject(buf)
  Object.assign(p.cfg, cfg)
  return { p, pecas: await analyze(buf) }
}
const valores = (r) => Object.fromEntries(r.items.map((i) => [i.key, i.after]))

test("o exemplo sai ajustado e o suporte é ligado", async () => {
  const { p, pecas } = await exemplo()
  const r = autoAdjust(p, "forca", pecas)
  const v = valores(r)
  assert.equal(v.enable_support, "1")
  assert.equal(v.sparse_infill_density, "25%")
  assert.equal(v.sparse_infill_pattern, "gyroid")
  assert.equal(v.wall_loops, undefined, "a única peça tem paredes próprias")
  assert.ok(r.items.every((i) => i.title && i.reason))
  const out = await openProject(new Uint8Array(await (await buildModified(p, r.items)).arrayBuffer()))
  assert.equal(out.cfg.enable_support, "1")
})

test("quem já ajustou bem não recebe mudança, e nada é piorado", async () => {
  const { p, pecas } = await exemplo({ enable_support: "1", wall_loops: "6", sparse_infill_density: "60%", sparse_infill_pattern: "cubic", layer_height: "0.12", top_shell_layers: "8", initial_layer_speed: "20", ironing_type: "top" })
  for (const uso of ["decorar", "chaveiro", "dia", "forca", "calor"]) assert.deepEqual(valores(autoAdjust(p, uso, pecas)), {}, uso)
})

test("sem medir a peça, avisa e não mexe no suporte", async () => {
  const { p } = await exemplo()
  const r = autoAdjust(p, "decorar", null)
  assert.equal(valores(r).enable_support, undefined)
  assert.match(r.warnings.join(), /suporte/)
})

test("temperatura fora da faixa do filamento é trazida para dentro", async () => {
  const { p, pecas } = await exemplo({ nozzle_temperature: ["260", "220", "180", "220"] })
  assert.deepEqual(valores(autoAdjust(p, "dia", pecas)).nozzle_temperature, ["240", "220", "190", "220"])
})

test("pausa ou troca de cor por altura trava a altura de camada, no automático e na IA", async () => {
  const { p } = await exemplo()
  const curva = [{ id: "2", altura: 40, base: 900, suporte: 0, topoPlano: 0, curvo: 0.5 }]
  assert.equal(valores(autoAdjust(p, "decorar", curva)).layer_height, "0.16")
  p.fixedLayers = true
  const r = autoAdjust(p, "decorar", curva)
  assert.equal(valores(r).layer_height, undefined)
  assert.match(r.warnings.join(), /troca de cor/)
  assert.equal(evaluateChanges(p, [{ chave: "layer_height", valor: "0.16" }])[0].status, "bad")
})

test("peça alta com pouco apoio ganha borda", async () => {
  const { p } = await exemplo()
  const v = valores(autoAdjust(p, "decorar", [{ id: "2", altura: 100, base: 50, suporte: 0, topoPlano: 0, curvo: 0 }]))
  assert.equal(v.brim_type, "outer_only")
  assert.equal(v.initial_layer_speed, "30")
})

test("ABS em impressora aberta avisa", async () => {
  const { p, pecas } = await exemplo({ filament_type: ["ABS"] })
  assert.match(autoAdjust(p, "dia", pecas).warnings.join(), /empenar/)
})

test("refinar com a IA parte do que o automático já ajustou", async () => {
  const { p, pecas } = await exemplo()
  const p2 = applyChanges(p, autoAdjust(p, "forca", pecas).items)
  const ia = evaluateChanges(p2, [{ chave: "sparse_infill_density", valor: "25%" }, { chave: "layer_height", valor: "0.16" }])
  assert.deepEqual(ia.map((i) => i.status), ["same", "change"])
  const out = await openProject(new Uint8Array(await (await buildModified(p2, [ia[1]])).arrayBuffer()))
  assert.equal(out.cfg.enable_support, "1")
  assert.equal(out.cfg.layer_height, "0.16")
  assert.ok(out.cfg.different_settings_to_system[0].split(";").includes("sparse_infill_pattern"))
  assert.equal(p.cfg.enable_support, "0", "o projeto original não muda")
})

test("o resumo para a IA leva o que o Fatiô mediu, fez e avisou, as regras dele e o limite de cada chave", async () => {
  const { p } = await exemplo()
  const pieces = [{ id: p.objects[0].id, altura: 80, base: 250, suporte: 320, topoPlano: 0, curvo: 0.4, virar: "" }]
  p.cfg.enable_support = "0"
  const auto = autoAdjust(p, "forca", pieces)
  const applied = auto.items
  const s = buildSummary(applyChanges(p, applied), { brand: "Voolt3D", use: "x", notes: "" }, "a.3mf", { pieces, applied, rules: RULES, warnings: ["Aviso de teste."] })
  assert.match(s, /altura 80\.0 mm; apoio na mesa 2\.5 cm²; área no ar sem apoio 3\.2 cm²; .*curva 40%/)
  assert.match(s, /- enable_support: .+ -> .+ \(Tem parte/)
  assert.match(s, /enable_support = 1/)
  assert.match(s, /4 para chaveiro .*ou aguentar força/)
  assert.match(s, /^layer_height = 0\.2 \| 0\.08 a 0\.28$/m)
  assert.match(s, /^nozzle_temperature = .* \| 190 a 240$/m)
  assert.match(s, /^brim_type = .* \| opções: auto_brim, /m)
  p.fixedLayers = true
  assert.match(buildSummary(p, { brand: "x", use: "x", notes: "" }, "a.3mf"), /^layer_height = 0\.2 \| não mudar$/m)
  assert.match(s, /Aviso de teste/)
  assert.match(s, /pesquise na internet/)
})

test("a IA não tira sozinha a proteção que a medida pede", () => {
  const ch = (key, before, after) => ({ key, before, after, status: "change", msg: "", conflicts: [] })
  const noAr = [{ suporte: 50 }], apoiada = [{ suporte: 0 }]
  const risky = (c, applied = [], pieces = noAr) => !!guardAi([c], applied, pieces)[0].risky
  assert.equal(risky(ch("enable_support", "1", "0")), true)
  assert.equal(risky(ch("enable_support", "1", "0"), [], apoiada), false)
  assert.equal(risky(ch("enable_support", "1", "0"), [], null), false)
  assert.equal(risky(ch("support_type", "tree(auto)", "normal(manual)")), true)
  assert.equal(risky(ch("support_type", "tree(auto)", "normal(auto)")), false)
  assert.equal(risky(ch("brim_type", "outer_only", "no_brim"), [{ key: "brim_type" }]), true)
  assert.equal(risky(ch("brim_type", "outer_only", "no_brim")), false)
  assert.equal(risky(ch("brim_width", "5", "8"), [{ key: "brim_width" }]), false)
  assert.equal(risky(ch("brim_width", "5", "2"), [{ key: "brim_width" }]), true)
})

test("arquivo de outra impressora: avisa como trocar sem perder os ajustes", async () => {
  const { p, pecas } = await exemplo()
  const avisos = (printer) => autoAdjust(p, "forca", pecas, printer); const texto = (printer) => avisos(printer).swap + avisos(printer).warnings.join()
  assert.match(texto("Bambu Lab P1S"), /feito para a Bambu Lab A1\. .*para a Bambu Lab P1S .*"Usar valor modificado"/)
  assert.doesNotMatch(texto("Bambu Lab A1"), /feito para/)
  assert.doesNotMatch(texto(), /feito para/)
  p.cfg.printer_model = undefined // sem o modelo, o nome do perfil traz o bico junto
  assert.doesNotMatch(texto("Bambu Lab A1"), /feito para/)
  p.cfg.filament_type = ["ABS"]
  assert.match(texto("Bambu Lab A1"), /empenar/)
  assert.doesNotMatch(texto("Bambu Lab P1S"), /empenar/)
  const s = buildSummary(p, { printer: "Bambu Lab P1S", brand: "x", use: "x", notes: "" }, "a.3mf")
  assert.match(s, /Impressora: Bambu Lab P1S/)
  assert.match(s, /feito para Bambu Lab A1.* e o app não troca a impressora/)
})

test("a mesa respeita a impressora escolhida, não só a do arquivo", async () => {
  const { p } = await exemplo()
  const pedir = (temp, printer, valor) => evaluateChanges({ ...p, printer, cfg: { ...p.cfg, textured_plate_temp: p.cfg.textured_plate_temp.map(() => temp) } }, [{ chave: "textured_plate_temp", valor, motivo: "x" }])[0].status
  assert.equal(pedir("75", "Bambu Lab P1S", 85), "change")
  assert.equal(pedir("75", "Bambu Lab A1 mini", 85), "bad")
  assert.equal(pedir("75", "Bambu Lab A1 mini", 80), "change")
  assert.equal(pedir("100", "Bambu Lab A1 mini", 90), "bad")
  assert.equal(pedir("100", "Bambu Lab A1 mini", 80), "bad")
})

test("bico diferente do arquivo: o que depende do bico não entra, e o aviso diz a faixa de camada", async () => {
  const { p, pecas } = await exemplo()
  const doBico = ["layer_height", "initial_layer_print_height", "wall_loops", "top_shell_layers", "outer_wall_speed", "initial_layer_speed", "filament_max_volumetric_speed"]
  const pedir = (q) => evaluateChanges(q, [["layer_height", 0.16], ["wall_loops", 6], ["outer_wall_speed", 100], ["nozzle_temperature", 225], ["sparse_infill_density", "30%"]].map(([chave, valor]) => ({ chave, valor, motivo: "x" }))).map((r) => r.status)
  for (const uso of ["decorar", "chaveiro", "dia", "forca", "calor"]) {
    const { items, swap } = autoAdjust({ ...p, nozzle: "0.6" }, uso, pecas, "Bambu Lab A1")
    assert.deepEqual(items.filter((i) => doBico.includes(i.key)), [], uso)
    assert.match(swap, /feito para bico 0,4\. No Bambu Studio, troque o bico para 0,6 .* entre 0,12 e 0,42 mm\./)
    // Vazio ou igual ao do arquivo: tudo como antes
    for (const nozzle of ["", "0.4"]) assert.deepEqual(autoAdjust({ ...p, nozzle }, uso, pecas), autoAdjust(p, uso, pecas))
  }
  assert.deepEqual(pedir({ ...p, nozzle: "0.2" }), ["bad", "bad", "bad", "change", "change"])
  assert.deepEqual(pedir({ ...p, nozzle: "0.4" }), ["change", "change", "change", "change", "change"])
  assert.match(autoAdjust({ ...p, nozzle: "0.2" }, "forca", pecas, "Bambu Lab P1S").swap, /para a Bambu Lab A1 com bico 0,4\. .*a impressora para a Bambu Lab P1S e o bico para 0,2 .* entre 0,04 e 0,14 mm/)
  const s = buildSummary({ ...p, nozzle: "0.6" }, { brand: "x", use: "x" }, "a.3mf")
  assert.match(s, /bico 0\.6 mm\nPense nesta máquina.*\nAtenção: o arquivo foi feito para bico 0\.4 mm/)
  assert.match(s, /\nlayer_height = .* \| não mudar\n/)
  assert.doesNotMatch(s, /\nfan_max_speed = .* \| não mudar\n/)
})

test("material diferente do arquivo: temperatura, mesa, ventoinha e vazão não entram", async () => {
  const { p, pecas } = await exemplo()
  const pedir = (q) => evaluateChanges(q, [["nozzle_temperature", 225], ["textured_plate_temp", 60], ["fan_max_speed", 70], ["filament_max_volumetric_speed", 13], ["sparse_infill_density", "30%"]].map(([chave, valor]) => ({ chave, valor, motivo: "x" }))).map((r) => r.status)
  assert.deepEqual(pedir({ ...p, material: "PETG" }), ["bad", "bad", "bad", "bad", "change"])
  for (const material of ["", "PLA"]) {
    assert.deepEqual(pedir({ ...p, material }), pedir(p))
    assert.deepEqual(autoAdjust({ ...p, material }, "decorar", pecas), autoAdjust(p, "decorar", pecas))
  }
  // Temperatura do arquivo fora da faixa do PLA: com PETG, não é para corrigir
  const quente = { ...p, cfg: { ...p.cfg, nozzle_temperature: ["260", "260", "260", "260"] } }
  assert.ok(autoAdjust(quente, "dia", pecas).items.some((i) => i.key === "nozzle_temperature"))
  assert.ok(!autoAdjust({ ...quente, material: "PETG" }, "dia", pecas).items.some((i) => i.key === "nozzle_temperature"))
  assert.match(autoAdjust({ ...p, material: "PETG" }, "dia", pecas, "Bambu Lab A1").swap, /feito para PLA\. .*filamento para PETG antes de fatiar.*"Descartar valor modificado"\.$/)
  assert.match(autoAdjust({ ...p, material: "PETG" }, "dia", pecas, "Bambu Lab P1S").swap, /para a Bambu Lab P1S .*"Usar valor modificado".* Troque também o filamento para PETG/)
  assert.match(autoAdjust({ ...p, material: "ABS" }, "dia", pecas, "Bambu Lab A1").warnings.join(), /ABS costuma empenar/)
  const misto = { ...p, cfg: { ...p.cfg, filament_type: ["PLA", "PETG", "PLA", "PLA"] } }
  assert.equal(autoAdjust(misto, "dia", pecas).swap, "")
  assert.match(autoAdjust({ ...misto, material: "PLA" }, "dia", pecas).swap, /feito para PLA e PETG/)
  const s = buildSummary({ ...p, material: "PETG" }, { brand: "x", use: "x" }, "a.3mf")
  assert.match(s, /vai imprimir tudo em PETG/)
  assert.match(s, /\nnozzle_temperature = .* \| não mudar\n/)
  assert.doesNotMatch(buildSummary(p, { brand: "x", use: "x" }, "a.3mf"), /imprimir tudo em/)
})

test("uso escrito pela pessoa: regras do dia a dia, e o texto vai para a IA", async () => {
  const { p, pecas } = await exemplo()
  const chaves = (uso) => autoAdjust(p, uso, pecas).items.map((i) => [i.key, i.after])
  assert.deepEqual(chaves("outro"), chaves("dia"))
  assert.match(buildSummary(p, { brand: "x", use: "suporte que fica no sol" }, "a.3mf"), /Uso da peça: suporte que fica no sol/)
})

test("lista única: uma linha por configuração, com o valor do arquivo como ponto de partida", async () => {
  const { p } = await exemplo()
  const pieces = [{ id: "9", altura: 80, base: 4000, suporte: 320, topoPlano: 0, curvo: 0, virar: "" }]
  p.objects = []
  p.cfg.enable_support = "0"
  const auto = autoAdjust(p, "forca", pieces).items
  const base = applyChanges(p, auto)
  const junta = (alteracoes) => joinChanges(p, auto, guardAi(evaluateChanges(base, alteracoes), auto, pieces))
  const acha = (rows, key) => rows.filter((r) => r.key === key)
  const rows = junta([
    { chave: "wall_loops", valor: 6, motivo: "mais firme" }, // muda o do Fatiô
    { chave: "enable_support", valor: 0 }, // tiraria a proteção
    { chave: "sparse_infill_density", valor: "15%", motivo: "chega" }, // volta ao do arquivo
    { chave: "sparse_infill_pattern", valor: "gyroid" }, // concorda
    { chave: "nozzle_temperature", valor: 225 }, // só dela
    { chave: "nozzle_temperature_initial_layer", valor: 300 }, // fora do limite
  ])
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length)
  const [parede] = acha(rows, "wall_loops")
  assert.deepEqual([parede.from, parede.before, parede.after, parede.on], ["ia", "2", "6", true])
  const [suporte] = acha(rows, "enable_support")
  assert.deepEqual([suporte.from, suporte.after, suporte.on], ["fatio", "1", true])
  assert.match(suporte.msg, /pode cair/)
  const [preench] = acha(rows, "sparse_infill_density")
  assert.deepEqual([preench.from, preench.on], ["fatio", false])
  assert.deepEqual(acha(rows, "sparse_infill_pattern").map((r) => [r.from, r.on]), [["fatio", true]])
  assert.equal(acha(rows, "nozzle_temperature")[0].from, "ia")
  assert.equal(acha(rows, "nozzle_temperature_initial_layer").length, 0)
  // Só o que ficou marcado muda no arquivo; o resto sai com o valor de antes.
  const sai = await openProject(await (await buildModified(p, rows.filter((r) => r.on))).arrayBuffer())
  assert.deepEqual([sai.cfg.wall_loops, sai.cfg.enable_support, sai.cfg.sparse_infill_density], ["6", "1", p.cfg.sparse_infill_density])
})

const PERFIS = JSON.parse(readFileSync(new URL("../src/lib/materiais.json", import.meta.url)))

test("trocar o material põe o perfil oficial no arquivo", async () => {
  const { p, pecas } = await exemplo()
  const c = swapFilament({ ...p, material: "PETG" }, PERFIS, "Bambu Lab A1")
  assert.equal(c.swapped, "PLA")
  assert.deepEqual(c.cfg.filament_type, ["PETG", "PETG", "PETG", "PETG"])
  assert.deepEqual(c.cfg.filament_settings_id, Array(4).fill("Generic PETG @BBL A1"))
  assert.deepEqual(c.cfg.nozzle_temperature, ["255", "255", "255", "255"])
  assert.deepEqual(c.cfg.filament_colour, p.cfg.filament_colour)
  assert.equal(p.cfg.nozzle_temperature[0], "220") // o arquivo aberto não muda
  // Já convertido: sem aviso de troca, e a temperatura volta a ser ajustável, na faixa do PETG
  assert.equal(autoAdjust(c, "dia", pecas, "Bambu Lab A1").swap, "")
  const temp = (v) => evaluateChanges(c, [{ chave: "nozzle_temperature", valor: v, motivo: "x" }])[0].status
  assert.deepEqual([temp(245), temp(210), temp(290)], ["change", "bad", "bad"])
  assert.match(buildSummary(c, { brand: "x", use: "x" }, "a.3mf"), /já trocou para PETG/)
  const sai = await openProject(new Uint8Array(await (await buildModified(c, [])).arrayBuffer()))
  assert.deepEqual(sai.cfg.filament_type, c.cfg.filament_type)
})

test("trocar o material apaga o que era mudança sobre o filamento antigo e refaz as listas por tipo de bico", async () => {
  const { p } = await exemplo()
  const cfg = { ...p.cfg, printer_model: "Bambu Lab P1S", filament_type: ["PLA", "PLA"], filament_settings_id: ["a", "b"], nozzle_temperature: ["200", "200"],
    filament_self_index: ["1", "2"], filament_extruder_variant: ["Direct Drive Standard", "Direct Drive Standard"],
    different_settings_to_system: ["wall_loops", "nozzle_temperature", "fan_max_speed", ""], inherits_group: ["x", "y", "z", "w"] }
  const c = swapFilament({ ...p, cfg, material: "PC" }, PERFIS, "").cfg
  assert.deepEqual(c.different_settings_to_system, ["wall_loops", "", "", ""])
  assert.deepEqual(c.inherits_group, ["x", "", "", "w"])
  assert.deepEqual(c.filament_self_index, ["1", "1", "2", "2"])
  assert.equal(c.nozzle_temperature.length, 4)
})

test("na dúvida, o material do arquivo não é trocado", async () => {
  const { p, pecas } = await exemplo()
  const fica = (cfg, material = "PETG", mais = {}) => {
    const q = { ...p, ...mais, cfg: { ...p.cfg, ...cfg }, material }, r = swapFilament(q, PERFIS, mais.printer)
    assert.equal(r.swapped, undefined)
    assert.equal(r.cfg, q.cfg)
    return r
  }
  fica({}, "")
  fica({}, "PLA")
  fica({ filament_type: ["PLA", "PETG", "PLA", "PLA"] }) // misturado
  fica({ filament_is_support: ["0", "1", "0", "0"] })
  fica({ nozzle_diameter: ["0.4", "0.4"], printer_model: "Bambu Lab H2D" }) // dois bicos
  fica({ nozzle_volume_type: ["High Flow"] })
  fica({ printer_model: "Outra marca" })
  assert.equal(swapFilament({ ...p, material: "PETG" }, null).swapped, undefined) // a tabela não carregou
  // Sem perfil da Bambu: TPU no bico 0.2, ABS na A1 mini (a escolhida, mesmo com o arquivo sendo da A1)
  assert.equal(fica({}, "TPU", { nozzle: "0.2" }).noProfile, true)
  const mini = fica({}, "ABS", { printer: "Bambu Lab A1 mini" })
  assert.match(autoAdjust(mini, "dia", pecas, "Bambu Lab A1").swap, /não tem perfil de ABS/)
})

test("placa da mesa: vai para o arquivo com a temperatura dela, inclusive onde cada placa tinha a sua", async () => {
  const o = await openProject(await makeExample()), n = o.cfg.filament_type.length, t = v => Array(n).fill(v)
  const cfg = { ...o.cfg, cool_plate_temp: t("35"), cool_plate_temp_initial_layer: t("35"), textured_plate_temp_initial_layer: t("55") }
  const p = { ...o, cfg, modelXml: o.modelXml.replace("<plate>", '<plate>\n    <metadata key="bed_type" value="Textured PEI Plate"/>') }
  const fria = swapPlate({ ...p, plate: "Cool Plate" }, PERFIS)
  assert.equal(fria.plateFrom, "Textured PEI Plate")
  const q = await openProject(await (await buildModified(fria, [])).arrayBuffer())
  assert.equal(q.cfg.curr_bed_type, "Cool Plate")
  assert.doesNotMatch(q.modelXml, /bed_type/)
  assert.match(q.modelXml, /plater_id/)
  assert.equal(q.cfg.cool_plate_temp[0], "35")
  assert.match(buildSummary(fria, { brand: "Sunlu", use: "x" }, "x.3mf"), /Mesa em uso: Cool Plate .*cool_plate_temp/)
  // Mesma placa: só sai o tipo próprio; sem ele, o projeto volta como veio.
  const igual = { ...o, cfg, plate: "Textured PEI Plate" }
  assert.equal(swapPlate(igual, PERFIS), igual)
  assert.doesNotMatch(swapPlate({ ...p, plate: "Textured PEI Plate" }, PERFIS).modelXml, /bed_type/)
})

test("placa da mesa: na dúvida não troca e avisa", async () => {
  const o = await openProject(await makeExample()), n = o.cfg.filament_type.length, t = v => Array(n).fill(v)
  const cfg = { ...o.cfg, cool_plate_temp: t("35"), cool_plate_temp_initial_layer: t("35") }
  const casos = [
    [{ ...cfg, printer_model: "Bambu Lab A1 mini", printer_settings_id: "Bambu Lab A1 mini 0.4 nozzle" }, PERFIS], // não aceita a fria
    [{ ...cfg, printer_model: "Outra", printer_settings_id: "Outra" }, PERFIS],
    [o.cfg, PERFIS], // sem a temperatura dessa placa
    [cfg, null], // a tabela não carregou
  ]
  for (const [c, tabela] of casos) {
    const r = swapPlate({ ...o, cfg: c, plate: "Cool Plate" }, tabela)
    assert.equal(r.cfg.curr_bed_type, "Textured PEI Plate")
    assert.match(autoAdjust(r, "dia", null, "").swap, /escolha a placa Fria \(Cool Plate\)/)
  }
  // Temperatura 0: o Bambu Studio não fatia, e o Fatiô diz quais servem.
  const zero = swapPlate({ ...o, cfg: { ...cfg, cool_plate_temp: t("0") }, plate: "Cool Plate", noPlates: ["High Temp Plate"] }, PERFIS)
  const aviso = autoAdjust(zero, "dia", null, "").warnings.join()
  assert.match(aviso, /placa Fria não é indicada para PLA/)
  assert.match(aviso, /Use uma destas: Texturizada\./)
  // Trocar a impressora lá pode mudar a placa.
  assert.match(autoAdjust(swapPlate({ ...o, cfg, plate: "Cool Plate" }, PERFIS), "dia", null, "Bambu Lab P1S").swap, /placa continua Fria/)
})

test("chaveiro reforça a argola, e sol ou calor avisa quando é PLA", async () => {
  const p = await openProject(await makeExample())
  const pl = (uso, q = p) => autoAdjust(q, uso, null)
  // A peça do exemplo tem parede própria; aqui vale a do projeto
  assert.equal(pl("chaveiro", { ...p, objects: [] }).items.find((x) => x.key === "wall_loops").after, "4")
  assert.match(pl("calor").warnings.join(), /PLA entorta no sol/)
  assert.doesNotMatch(pl("dia").warnings.join(), /entorta no sol/)
  assert.doesNotMatch(pl("calor", { ...p, cfg: { ...p.cfg, filament_type: ["PETG", "PETG", "PETG", "PETG"] } }).warnings.join(), /entorta no sol/)
  assert.doesNotMatch(pl("calor", { ...p, material: "PETG" }).warnings.join(), /entorta no sol/)
})
