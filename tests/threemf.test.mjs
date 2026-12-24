import test from "node:test"
import assert from "node:assert/strict"
import { openProject, buildSummary, extractJson, evaluateChanges, buildModified, makeExample } from "../src/lib/threemf.js"

const form = { brand: "Multifila", use: "Decorativa", notes: "" }
const RESP = '```json\n{"alteracoes":[' +
  '{"chave":"layer_height","valor":"0.16","motivo":"detalhe"},' +
  '{"chave":"wall_loops","valor":4},' +
  '{"chave":"sparse_infill_density","valor":"20"},' +
  '{"chave":"nozzle_temperature","valor":215},' +
  '{"chave":"layer_height","valor":"0.5"},' +
  '{"chave":"machine_max_speed_x","valor":"900"},' +
  '{"chave":"sparse_infill_pattern","valor":"Gyroid"},' +
  '{"chave":"brim_type","valor":"auto_brim"},' +
  '{"chave":"fan_min_speed","valor":[50,50]}' + ']}\n```'

test("lê o projeto de exemplo", async () => {
  const p = await openProject(await makeExample())
  assert.equal(p.objects[0].name, "Suporte de celular")
  assert.deepEqual(p.objects[0].overrides, ["wall_loops"])
  assert.equal(p.plates, 1)
  assert.match(buildSummary(p, form, "x.3mf"), /layer_height = 0.2/)
})

test("valida as alterações", async () => {
  const p = await openProject(await makeExample())
  const it = evaluateChanges(p, extractJson(RESP))
  assert.equal(it[0].status, "change")
  assert.deepEqual(it[1].conflicts, ["Suporte de celular"])
  assert.equal(it[2].after, "20%")
  assert.deepEqual(it[3].after, ["215", "215", "215", "215"])
  assert.equal(it[4].status, "bad")
  assert.equal(it[5].status, "bad")
  assert.equal(it[6].after, "gyroid")
  assert.equal(it[7].status, "same")
  assert.equal(it[8].status, "bad")
})

test("grava um 3MF que reabre com os valores novos", async () => {
  const p = await openProject(await makeExample())
  const acc = evaluateChanges(p, extractJson(RESP)).filter((i) => i.status === "change")
  for (const removeOverrides of [false, true]) {
    const out = new Uint8Array(await (await buildModified(p, acc, { removeOverrides })).arrayBuffer())
    const p2 = await openProject(out)
    assert.equal(p2.cfg.layer_height, "0.16")
    assert.equal(p2.cfg.sparse_infill_density, "20%")
    assert.equal(p2.cfg.printer_model, "Bambu Lab A1")
    assert.equal(p2.objects[0].overrides.length, removeOverrides ? 0 : 1)
  }
})

test("marca as chaves alteradas para o Bambu Studio não voltar ao perfil do sistema", async () => {
  // Ao abrir o projeto, o Bambu Studio volta ao valor do perfil toda chave fora de different_settings_to_system.
  const p = await openProject(await makeExample())
  const acc = evaluateChanges(p, extractJson(RESP)).filter((i) => i.status === "change")
  const out = new Uint8Array(await (await buildModified(p, acc)).arrayBuffer())
  const d = (await openProject(out)).cfg.different_settings_to_system
  assert.equal(d.length, 6)
  const keys = (s) => s.split(";").filter(Boolean)
  assert.deepEqual(keys(d[0]), ["enable_support", "layer_height", "wall_loops", "sparse_infill_density", "sparse_infill_pattern"])
  for (const i of [1, 2, 3, 4]) assert.deepEqual(keys(d[i]), ["nozzle_temperature"])
  assert.equal(d[5], "")
})

test("cria a lista de diferenças quando o projeto não tem", async () => {
  const p = await openProject(await makeExample())
  delete p.cfg.different_settings_to_system
  const acc = evaluateChanges(p, extractJson(RESP)).filter((i) => i.status === "change")
  const out = new Uint8Array(await (await buildModified(p, acc)).arrayBuffer())
  const d = (await openProject(out)).cfg.different_settings_to_system
  assert.equal(d.length, 6)
  assert.ok(d[0].split(";").includes("layer_height"))
  assert.ok(d[2].split(";").includes("nozzle_temperature"))
})

test("altera a parede única do topo e marca para o Bambu Studio", async () => {
  const p = await openProject(await makeExample())
  const it = evaluateChanges(p, { alteracoes: [
    { chave: "top_one_wall_type", valor: "not apply" },
    { chave: "top_one_wall_type", valor: "duas paredes" },
  ] })
  assert.equal(it[0].status, "change")
  assert.equal(it[0].after, "not apply")
  assert.equal(it[1].status, "bad")
  assert.match(buildSummary(p, form, "x.3mf"), /top_one_wall_type = all top/)
  const out = await openProject(new Uint8Array(await (await buildModified(p, [it[0]])).arrayBuffer()))
  assert.equal(out.cfg.top_one_wall_type, "not apply")
  assert.ok(out.cfg.different_settings_to_system[0].split(";").includes("top_one_wall_type"))
})

test("aceita lista mandada como texto (\"[15]\")", async () => {
  const p = await openProject(await makeExample())
  const it = evaluateChanges(p, [
    { chave: "fan_min_speed", valor: "[15]" },
    { chave: "outer_wall_speed", valor: "[150]" },
    { chave: "nozzle_temperature", valor: "['210', '210', '210', '210']" },
  ])
  assert.deepEqual(it[0].after, ["15", "15", "15", "15"])
  assert.notEqual(it[1].status, "bad", it[1].msg)
  assert.equal([].concat(it[1].after)[0], "150")
  assert.deepEqual(it[2].after, ["210", "210", "210", "210"])
})

/* ---------- Limites que dependem do projeto (23/12/2026) ---------- */
const projeto = async (cfg = {}) => {
  const p = await openProject(await makeExample())
  Object.assign(p.cfg, cfg)
  return p
}
const um = (p, chave, valor) => evaluateChanges(p, [{ chave, valor }])[0]

test("temperatura do bico respeita a faixa do filamento que vem no arquivo", async () => {
  const p = await projeto()
  assert.equal(um(p, "nozzle_temperature", 300).status, "bad")
  assert.equal(um(p, "nozzle_temperature", 160).status, "bad")
  assert.equal(um(p, "nozzle_temperature_initial_layer", 245).status, "bad")
  assert.equal(um(p, "nozzle_temperature", 240).status, "change")
})

test("sem a faixa no arquivo, a temperatura do bico só anda 20 °C", async () => {
  const p = await projeto({ nozzle_temperature_range_low: undefined, nozzle_temperature_range_high: undefined })
  assert.equal(um(p, "nozzle_temperature", 241).status, "bad")
  assert.equal(um(p, "nozzle_temperature", 240).status, "change")
})

test("mesa: no máximo 15 °C de diferença, o teto da impressora e nada em mesa não indicada", async () => {
  const p = await projeto({ cool_plate_temp: ["0", "0", "0", "0"] })
  assert.equal(um(p, "textured_plate_temp", 120).status, "bad")
  assert.equal(um(p, "textured_plate_temp", 70).status, "change")
  assert.equal(um(p, "textured_plate_temp", 71).status, "bad")
  assert.equal(um(p, "cool_plate_temp", 10).status, "bad")
  const quente = ["75", "75", "75", "75"]
  assert.equal(um(await projeto({ printer_model: "Bambu Lab A1 mini", textured_plate_temp: quente }), "textured_plate_temp", 85).status, "bad")
  assert.equal(um(await projeto({ textured_plate_temp: quente }), "textured_plate_temp", 85).status, "change")
})

test("altura de camada segue o bico", async () => {
  const b2 = await projeto({ nozzle_diameter: ["0.2"], min_layer_height: ["0.04"], max_layer_height: ["0.14"] })
  assert.equal(um(b2, "layer_height", "0.32").status, "bad")
  assert.equal(um(b2, "layer_height", "0.1").status, "change")
  const b8 = await projeto({ nozzle_diameter: ["0.8"], min_layer_height: undefined, max_layer_height: undefined })
  assert.equal(um(b8, "layer_height", "0.4").status, "change")
  assert.equal(um(b8, "layer_height", "0.6").status, "bad")
})

test("vazão não passa de 25% acima do perfil", async () => {
  const p = await projeto({ filament_max_volumetric_speed: ["12", "12", "12", "12"] })
  assert.equal(um(p, "filament_max_volumetric_speed", 15).status, "change")
  assert.equal(um(p, "filament_max_volumetric_speed", 16).status, "bad")
})

test("materiais misturados exigem um valor por filamento, cada um na sua faixa", async () => {
  const p = await projeto({
    filament_type: ["PLA", "PETG", "PLA", "PLA"], nozzle_temperature: ["220", "255", "220", "220"],
    nozzle_temperature_range_low: ["190", "220", "190", "190"], nozzle_temperature_range_high: ["240", "260", "240", "240"],
  })
  assert.equal(um(p, "nozzle_temperature", 225).status, "bad")
  assert.equal(um(p, "fan_min_speed", 50).status, "bad")
  assert.equal(um(p, "nozzle_temperature", [215, 250, 215, 215]).status, "change")
  assert.equal(um(p, "nozzle_temperature", [250, 215, 215, 215]).status, "bad")
  assert.equal(um(p, "outer_wall_speed", 150).status, "change")
  assert.match(buildSummary(p, form, "x.3mf"), /mistura materiais/)
})

test("impressora com dois bicos: uma temperatura por filamento vale para as posições dele", async () => {
  const p = await projeto({
    filament_type: ["PLA", "PETG"], filament_settings_id: ["a", "b"], filament_self_index: ["1", "1", "2", "2"],
    nozzle_temperature: ["220", "220", "255", "255"], nozzle_temperature_range_low: ["190", "220"], nozzle_temperature_range_high: ["240", "260"],
  })
  assert.deepEqual(um(p, "nozzle_temperature", [210, 250]).after, ["210", "210", "250", "250"])
  assert.equal(um(p, "nozzle_temperature", [250, 250]).status, "bad")
})

test("rectilinear vira zig-zag, o nome que o Bambu Studio conhece", async () => {
  assert.equal(um(await projeto(), "sparse_infill_pattern", "rectilinear").after, "zig-zag")
})

test("valor igual ao do arquivo nunca aparece como fora do limite", async () => {
  assert.equal(um(await projeto({ travel_speed: ["700"] }), "travel_speed", 700).status, "same")
})

test("chave repetida: vale a primeira", async () => {
  const it = evaluateChanges(await projeto(), [{ chave: "layer_height", valor: "0.16" }, { chave: "layer_height", valor: "0.24" }])
  assert.deepEqual(it.map((i) => i.status), ["change", "bad"])
})

test("resumo diz a mesa em uso e só chama de por filamento o que é", async () => {
  const s = buildSummary(await projeto({ curr_bed_type: "Textured PEI Plate", outer_wall_speed: ["200"] }), form, "x.3mf")
  assert.match(s, /Mesa em uso: Textured PEI Plate/)
  assert.match(s, /outer_wall_speed = 200 \|/)
  assert.match(s, /nozzle_temperature = \[220, 220, 220, 220\] \(por filamento\)/)
})

test("tira do arquivo o fatiamento antigo", async () => {
  const p = await openProject(await makeExample())
  const base = p.zip.entries[0]
  const texto = (await import("node:zlib")).crc32
  // Monta um projeto já fatiado acrescentando as entradas que o Bambu Studio grava.
  const add = async (name, s) => {
    const data = new TextEncoder().encode(s)
    const cab = new Uint8Array(30 + name.length)
    const off = p.zip.u8.length
    new DataView(cab.buffer).setUint32(0, 0x04034b50, true)
    new DataView(cab.buffer).setUint16(26, name.length, true)
    cab.set(new TextEncoder().encode(name), 30)
    const u8 = new Uint8Array(off + cab.length + data.length)
    u8.set(p.zip.u8); u8.set(cab, off); u8.set(data, off + cab.length)
    p.zip.u8 = u8; p.zip.dv = new DataView(u8.buffer)
    p.zip.entries.push({ ...base, method: 0, crc: texto(data), csize: data.length, usize: data.length, offset: off, name, nameBytes: new TextEncoder().encode(name) })
  }
  await add("Metadata/plate_1.gcode", "G1 X1")
  await add("Metadata/plate_1.gcode.md5", "abc")
  await add("Metadata/_rels/model_settings.config.rels", '<Relationship Target="/Metadata/plate_1.gcode"/>')
  await add("Metadata/slice_info.config", '<config>\n  <header>\n  </header>\n  <plate>\n    <metadata key="weight" value="9"/>\n  </plate>\n</config>\n')
  p.modelXml = p.modelXml.replace("</plate>", '  <metadata key="gcode_file" value="Metadata/plate_1.gcode"/>\n  </plate>')
  const out = await openProject(new Uint8Array(await (await buildModified(p, [um(p, "layer_height", "0.16")])).arrayBuffer()))
  assert.equal(out.sliced, false)
  assert.ok(!out.zip.entries.some((e) => /gcode|_rels\/model_settings/.test(e.name)))
  assert.match(out.modelXml, /key="gcode_file" value=""/)
  assert.equal(out.objects[0].name, "Suporte de celular")
  const si = out.zip.entries.find((e) => e.name === "Metadata/slice_info.config")
  assert.ok(si && si.usize < 60)
})

test("colar o próprio pedido não vale como resposta", async () => {
  const s = buildSummary(await openProject(await makeExample()), form, "x.3mf")
  assert.throws(() => extractJson(s), /é o pedido, não a resposta/)
  assert.ok(extractJson(s + '\n```json\n{"alteracoes":[]}\n```'))
})
