"""Gera src/lib/materiais.json com os perfis genéricos de filamento do Bambu Studio instalado.
Rode de novo quando a Bambu lançar impressora ou mudar os perfis: python3 scripts/materiais.py"""
import glob, json, os

BBL = "/Applications/BambuStudio.app/Contents/Resources/profiles/BBL/"
MATERIAIS = ["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PLA-CF", "PETG-CF"]
NAO_TESTADAS = {"Bambu Lab H3C", "Bambu Lab P3C"}  # não estão no app
FORA = {"type", "name", "inherits", "include", "from", "setting_id", "instantiation", "description", "filament_id",
        "compatible_printers", "compatible_printers_condition", "compatible_prints", "compatible_prints_condition", "filament_settings_id"}


def carrega(pasta):
    r = {}
    for f in glob.glob(BBL + pasta + "/**/*.json", recursive=True):
        j = json.load(open(f))
        r[j.get("name", os.path.basename(f)[:-5])] = j
    return r


FIL, MAQ = carrega("filament"), carrega("machine")


def completo(tab, nome):
    j = tab.get(nome, {})
    r = completo(tab, j["inherits"]) if j.get("inherits") else {}
    for i in j.get("include") or []:
        r = {**r, **completo(tab, i)}
    return {**r, **j}


impressoras, perfis, base, chaves = {}, {}, {}, None
maquinas = {n: completo(MAQ, n) for n in sorted(MAQ) if MAQ[n].get("instantiation") == "true"}
for nome in sorted(FIL):
    mat = nome.split(" @")[0].removeprefix("Generic ")
    if not nome.startswith("Generic ") or mat not in MATERIAIS or FIL[nome].get("instantiation") != "true":
        continue
    p = completo(FIL, nome)
    assert p["filament_type"] == [mat], nome
    variantes = p.get("filament_extruder_variant", ["Direct Drive Standard"])
    assert variantes[0] == "Direct Drive Standard", nome
    simples = False
    for maq in p["compatible_printers"]:
        m = maquinas.get(maq)
        if not m or m["printer_model"] in NAO_TESTADAS:
            continue
        impressoras.setdefault(m["printer_model"], {}).setdefault(m["printer_variant"], {})[mat] = nome
        simples |= len(m["nozzle_diameter"]) == 1
    if not simples:
        continue  # impressora de dois bicos: só interessa saber que o perfil existe
    v = {k: (x if isinstance(x, list) else [x]) for k, x in p.items() if k not in FORA}
    # O projeto guarda estas quatro com os dois nomes.
    for novo, antigo in (("optional_cooling_fan_speed", "additional_cooling_fan_speed"), ("close_optional_fan_first_x_layers", "close_additional_fan_first_x_layers"),
                         ("optional_fan_full_speed_layer", "additional_fan_full_speed_layer"), ("first_x_layer_optional_fan_speed", "first_x_layer_fan_speed")):
        v.setdefault(novo, v[antigo])
    v["filament_extruder_variant"] = variantes
    # Só alguns perfis trazem estas; nos outros vale o padrão do Bambu Studio (nil: o da impressora).
    for k, padrao in (("fins_extrude_safe_temp", ["0"]), ("pre_start_fan_time", ["0"]),
                      ("filament_retract_length_toolchange", ["nil"] * len(variantes)), ("filament_retract_restart_extra_toolchange", ["nil"] * len(variantes))):
        v.setdefault(k, padrao)
    base.setdefault(mat, v)
    chaves = chaves or set(v)
    assert set(v) == chaves, (nome, set(v) ^ chaves)  # chave só de alguns: sobraria o valor do material antigo
    perfis[nome] = {"id": p["filament_id"], "v": {k: x for k, x in v.items() if base[mat].get(k) != x}}

# Placas que a Bambu não aceita em cada impressora, com o nome que vai no projeto.
sem_placa = {n: [x.split(" / ")[-1] for x in MAQ[n].get("not_support_bed_type", "").split(";") if x and x != "3D Effect Plate"] for n in sorted(impressoras)}

saida = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../src/lib/materiais.json")
json.dump({"impressoras": impressoras, "semPlaca": sem_placa, "base": base, "perfis": perfis}, open(saida, "w"), ensure_ascii=False, separators=(",", ":"), sort_keys=True)
print(len(impressoras), "impressoras,", len(perfis), "perfis,", os.path.getsize(saida) // 1024, "KB")
