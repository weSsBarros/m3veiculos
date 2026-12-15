// "R$ 10.000,00" por extenso nos contratos: 10000 → "dez mil reais"; 1250.5 → "mil duzentos e cinquenta reais e
// cinquenta centavos".
const UNITS = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const HUNDREDS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']

function below1000(n) {
  if (n === 100) return 'cem'
  const rest = n % 100
  const tens = rest < 20 ? UNITS[rest] : [TENS[Math.floor(rest / 10)], UNITS[rest % 10]].filter(Boolean).join(' e ')
  return [HUNDREDS[Math.floor(n / 100)], tens].filter(Boolean).join(' e ')
}

function integerText(n) {
  const groups = [
    [Math.floor(n / 1e6), (g) => (g === 1 ? 'um milhão' : `${below1000(g)} milhões`)],
    [Math.floor(n / 1000) % 1000, (g) => (g === 1 ? 'mil' : `${below1000(g)} mil`)],
    [n % 1000, below1000],
  ].filter(([g]) => g > 0)
  return groups.reduce((text, [g, write], i) => {
    if (i === 0) return write(g)
    // "dez mil e cem", "mil e vinte", mas "mil duzentos e cinquenta"
    const last = i === groups.length - 1 && (g <= 100 || g % 100 === 0)
    return `${text}${last ? ' e ' : ' '}${write(g)}`
  }, '')
}

// shortcut: vai até R$ 999.999.999,99; acima disso devolve '' (venda de carro não chega lá)
export function valorExtenso(value) {
  const total = Math.round(Number(value) * 100)
  if (!(total > 0) || total >= 1e11) return ''
  const reais = Math.floor(total / 100)
  const cents = total % 100
  const parts = []
  if (reais) parts.push(`${integerText(reais)}${reais % 1e6 === 0 ? ' de' : ''} ${reais === 1 ? 'real' : 'reais'}`)
  if (cents) parts.push(`${below1000(cents)} ${cents === 1 ? 'centavo' : 'centavos'}`)
  return parts.join(' e ')
}
