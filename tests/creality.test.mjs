import assert from "node:assert/strict"
import test from "node:test"
import { brandOf, buildSummary, evaluateChanges, extractJson, makeExample, openProject, otherBrand, swapFilament, swapPlate } from "../src/lib/threemf.js"
import { autoAdjust } from "../src/lib/automatico.js"

const creality = async (modelo, extra) => {
  const p = await openProject(await makeExample())
  const cfg = { ...p.cfg, printer_model: "Creality " + modelo, printer_settings_id: `Creality ${modelo} 0.4 nozzle`, ...extra }
  for (const k of Object.keys(cfg)) if (/^supertack_|^top_one_wall_type$/.test(k)) delete cfg[k]
  return { ...p, cfg, app: "Creality_Print V7.3.3" }
}
const um = (p, chave, valor) => evaluateChanges(p, [{ chave, valor }])[0]
const form = { printer: "Creality K1C", brand: "x", use: "x" }

test("marca pelo nome, e arquivo de outra marca não passa", async () => {
  assert.equal(brandOf("Creality K1C"), "Creality")
  assert.equal(brandOf("Bambu Lab A1"), "Bambu Lab")
  assert.equal(brandOf("Elegoo Neptune 4"), "")
  const k1c = await creality("K1C"), a1 = await openProject(await makeExample())
  assert.equal(otherBrand(k1c, "Creality Hi"), false)
  assert.equal(otherBrand(k1c, "Bambu Lab A1"), true)
  assert.equal(otherBrand(a1, "Creality K1C"), true)
  assert.equal(otherBrand(a1, "Bambu Lab P1S"), false)
  assert.equal(otherBrand(a1, ""), false)
  assert.equal(otherBrand({ ...a1, cfg: { ...a1.cfg, printer_model: "Elegoo Neptune 4" } }, "Bambu Lab A1"), true)
})

test("suporte orgânico sai com o nome de cada programa", async () => {
  const k = await creality("K1C", { support_style: "default" })
  assert.equal(um(k, "support_style", "tree_organic").after, "organic")
  assert.equal(um(k, "support_style", "organic").after, "organic")
  assert.match(buildSummary(k, form, "x.3mf"), /support_style = .*tree_hybrid, organic/)
  const b = { ...k, cfg: { ...k.cfg, printer_model: "Bambu Lab A1" } }
  assert.equal(um(b, "support_style", "organic").after, "tree_organic")
})

test("bico da Ender-3 V3 SE para em 260, no arquivo ou na impressora escolhida", async () => {
  const f = { nozzle_temperature_range_low: Array(4).fill("240"), nozzle_temperature_range_high: Array(4).fill("290"), nozzle_temperature: Array(4).fill("250") }
  const ke = await creality("Ender-3 V3 KE", f), se = await creality("Ender-3 V3 SE", f)
  assert.equal(um(ke, "nozzle_temperature", 280).status, "change")
  assert.equal(um(se, "nozzle_temperature", 260).status, "change")
  assert.equal(um(se, "nozzle_temperature", 265).status, "bad")
  assert.equal(um({ ...ke, printer: "Creality Ender-3 V3 SE" }, "nozzle_temperature", 280).status, "bad")
  const pc = await creality("Ender-3 V3 SE", { ...f, nozzle_temperature_range_low: Array(4).fill("270") })
  assert.match(um(pc, "nozzle_temperature", 275).msg, /não chega/)
})

test("placa epóxi: troca, e a temperatura dela passa pelos limites", async () => {
  const p = await creality("Hi", { curr_bed_type: "Textured PEI Plate", epoxy_resin_plate_temp: Array(4).fill("60"), epoxy_resin_plate_temp_initial_layer: Array(4).fill("60") })
  const q = swapPlate({ ...p, plate: "Epoxy Resin Plate" }, null)
  assert.equal(q.cfg.curr_bed_type, "Epoxy Resin Plate")
  assert.equal(um(q, "epoxy_resin_plate_temp", 65).status, "change")
  assert.equal(um(q, "epoxy_resin_plate_temp", 90).status, "bad")
  // Sem a temperatura no arquivo, manda escolher no programa.
  delete p.cfg.epoxy_resin_plate_temp
  assert.match(autoAdjust(swapPlate({ ...p, plate: "Epoxy Resin Plate" }, null), "dia", null, "Creality Hi").swap, /No Creality Print, escolha a placa Epóxi/)
})

test("avisos e pedido falam do Creality Print, nunca do Bambu Studio", async () => {
  const p = swapFilament({ ...(await creality("K1C")), material: "ABS", nozzle: "0.6", printer: "Creality Hi" }, null, "Creality Hi")
  const r = autoAdjust(p, "forca", null, "Creality Hi"), s = buildSummary(p, { ...form, printer: "Creality Hi" }, "x.3mf", { pieces: null, applied: r.items, warnings: r.warnings, rules: [] })
  assert.match(r.swap, /troque a impressora para a Creality Hi e o bico para 0,6 .*"Transferir".*filamento para ABS.*"Descartar"/)
  assert.match(r.warnings.join(), /empenar em impressora aberta/)
  assert.match(s, /Programa: Creality Print/)
  assert.match(s, /e da Creality para esta impressora/)
  assert.doesNotMatch(r.swap + r.warnings.join() + s, /Bambu/)
  assert.throws(() => extractJson(s), /é o pedido, não a resposta/)
})

test("SparkX: o arquivo vem sem a marca e é reconhecido como Creality", async () => {
  const p = await creality("K1C", { printer_model: "SPARKX i7", printer_settings_id: "SPARKX i7 0.4 nozzle", filament_type: Array(4).fill("ABS") })
  assert.equal(otherBrand(p, "Creality SPARKX i7"), false)
  assert.equal(otherBrand(p, "Bambu Lab A1"), true)
  const mesma = autoAdjust(p, "dia", null, "Creality SPARKX i7")
  assert.equal(mesma.swap, "")
  assert.match(mesma.warnings.join(), /empenar em impressora aberta/)
  assert.match(autoAdjust(p, "dia", null, "Creality SPARKX i8").swap, /para a Creality SPARKX i7\. No Creality Print, troque a impressora para a Creality SPARKX i8/)
  assert.match(buildSummary(p, { ...form, printer: "Creality SPARKX i7" }, "x.3mf"), /Programa: Creality Print/)
})
