import type { Linha, Peca, UseId } from "./automatico"

/** O que a pessoa já fez, para continuar se o celular recarregar a página enquanto ela está na IA. Fica só no aparelho dela. */
export type Andamento = {
  id: number
  nome: string
  minha: string
  meuBico: string
  placa: string
  uso: UseId | ""
  usoTexto: string
  marca: string
  material: string
  pecas: Peca[] | null
  ia: boolean
  mandou: boolean
  respondendo: boolean
  applied: boolean
  paste: string
  linhas: Linha[] | null
  fora: string[]
  removeOv: boolean
}

const VALIDADE = 2 * 60 * 60 * 1000 // dá tempo de ir à IA e voltar, sem trazer de volta uma peça de ontem

let banco: Promise<IDBDatabase> | undefined
const abrir = () =>
  (banco ??= new Promise((ok, erro) => {
    const r = indexedDB.open("fatio", 1)
    r.onupgradeneeded = () => r.result.createObjectStore("andamento")
    r.onsuccess = () => ok(r.result)
    r.onerror = () => erro(r.error)
  }))

async function usar<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const t = (await abrir()).transaction("andamento", modo)
  const r = fn(t.objectStore("andamento"))
  return new Promise((ok, erro) => {
    t.oncomplete = () => ok(r.result)
    t.onabort = () => erro(t.error)
  })
}

// Sem espaço ou em aba anônima, só não guarda: o Fatiô continua igual.
const semErro = (p: Promise<unknown>) => void p.catch(() => {})

export const guardarArquivo = (id: number, buf: ArrayBuffer) => semErro(usar("readwrite", (s) => s.put({ id, buf }, "arquivo")))
export const guardarPassos = (a: Andamento) => semErro(usar("readwrite", (s) => s.put({ ...a, quando: Date.now() }, "passos")))
export const esquecerPassos = () => semErro(usar("readwrite", (s) => s.delete("passos")))
export const esquecerTudo = () => semErro(usar("readwrite", (s) => s.clear()))

export async function lerAndamento(): Promise<(Andamento & { buf: ArrayBuffer }) | null> {
  const ler = async () => {
    const passos = (await usar("readonly", (s) => s.get("passos"))) as (Andamento & { quando: number }) | undefined
    if (passos && Date.now() - passos.quando < VALIDADE) {
      const arquivo = (await usar("readonly", (s) => s.get("arquivo"))) as { id: number; buf: ArrayBuffer } | undefined
      if (arquivo?.id === passos.id) return { ...passos, buf: arquivo.buf }
    }
    esquecerTudo()
    return null
  }
  // O Safari às vezes não responde ao abrir o banco: não deixa a tela esperando.
  return Promise.race([ler().catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 3000))])
}
