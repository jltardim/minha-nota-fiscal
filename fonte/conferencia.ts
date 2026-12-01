// Conferências sem rede nem arquivo: valor, CPF/CNPJ e se a NFS-e achada no governo é a mesma desta nota.
import { documento, trechoXml, valorXml, type Ambiente } from './dps'

/**
 * Valor em centavos. Aceita 1500, "1500.50", "1500,50", "1.500,00" e "1.500" (ponto de milhar, como se escreve no
 * Brasil). Devolve NaN quando não dá para ter certeza do valor, como em "1,500.00" ou com mais de 2 casas.
 */
export const centavos = (valor: string | number): number => {
  if (typeof valor === 'number') {
    const c = Math.round(valor * 100)
    return Number.isFinite(valor) && Math.abs(valor * 100 - c) < 1e-6 ? c : NaN
  }
  const texto = valor.replace(/[R$\s]/g, '')
  const normal = texto.includes(',')
    ? texto.replace(/\./g, '').replace(',', '.')
    : /^\d{1,3}(\.\d{3})+$/.test(texto)
      ? texto.replace(/\./g, '')
      : texto
  return /^\d+(\.\d{1,2})?$/.test(normal) ? Math.round(Number(normal) * 100) : NaN
}

/** CNPJ numérico ou alfanumérico: cada caractere vale o código ASCII menos 48 no cálculo do dígito (regra da Receita). */
export const cnpjValido = (cnpj: string): boolean => {
  const d = documento(cnpj)
  if (!/^[0-9A-Z]{12}\d{2}$/.test(d) || /^(.)\1+$/.test(d)) return false
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const soma = [...base].reduce((s, c, i) => s + (c.charCodeAt(0) - 48) * (pesos[i] ?? 0), 0)
    const r = soma % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(d.slice(0, 12)) === Number(d[12]) && dv(d.slice(0, 13)) === Number(d[13])
}

export const cpfValido = (cpf: string): boolean => {
  const d = documento(cpf)
  if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false
  const dv = (n: number) => {
    const soma = [...d.slice(0, n)].reduce((s, c, i) => s + Number(c) * (n + 1 - i), 0)
    const r = (soma * 10) % 11
    return r === 10 ? 0 : r
  }
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
}

const desescapar = (texto: string): string =>
  texto
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

/** Texto para comparar: sem diferença de escape, de espaços ou de quebra de linha. */
const comparavel = (texto: string): string => texto.normalize('NFC').replace(/\s+/g, ' ').trim()

export interface NotaEsperada {
  ambiente: Ambiente
  valorCentavos: number
  /** AAAA-MM-DD. Notas antigas, de antes de a prévia gravar a competência, não têm. */
  competencia?: string
  /** CPF ou CNPJ do cliente; vazio quando a nota é sem cliente. */
  tomador: string
  descricao: string
}

/**
 * O que a NFS-e achada no governo tem de diferente desta nota. Lista vazia: é esta nota. O número da DPS já bate
 * (a busca é por ele), e o CNPJ do prestador e a série estão dentro desse número.
 */
export const diferencasDaNota = (nfseXml: string, esperada: NotaEsperada): string[] => {
  const dps = trechoXml(nfseXml, 'infDPS') || nfseXml
  const diferencas: string[] = []
  const tpAmb = valorXml(dps, 'tpAmb')
  if (tpAmb !== (esperada.ambiente === 'producao' ? '1' : '2')) {
    diferencas.push(`ambiente (no governo: ${tpAmb === '1' ? 'produção' : tpAmb === '2' ? 'testes' : 'não informado'})`)
  }
  const vServ = valorXml(dps, 'vServ')
  if (vServ === undefined || Math.round(Number(vServ) * 100) !== esperada.valorCentavos) diferencas.push(`valor (no governo: ${vServ ?? 'não informado'})`)
  const dCompet = valorXml(dps, 'dCompet')
  if (esperada.competencia && dCompet !== esperada.competencia) diferencas.push(`competência (no governo: ${dCompet ?? 'não informada'})`)
  const toma = trechoXml(dps, 'toma')
  const docGoverno = toma ? (valorXml(toma, 'CNPJ') ?? valorXml(toma, 'CPF') ?? valorXml(toma, 'NIF') ?? '') : ''
  if (docGoverno !== esperada.tomador) diferencas.push(`cliente (no governo: ${docGoverno || 'sem cliente'})`)
  const descricao = valorXml(dps, 'xDescServ')
  if (descricao === undefined || comparavel(desescapar(descricao)) !== comparavel(esperada.descricao)) diferencas.push('descrição')
  return diferencas
}
