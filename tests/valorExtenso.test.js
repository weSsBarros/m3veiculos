import { test } from 'node:test'
import assert from 'node:assert/strict'
import { valorExtenso } from '../src/utils/valorExtenso.js'

test('valor por extenso em reais', () => {
  const cases = {
    1: 'um real', 0.01: 'um centavo', 20: 'vinte reais', 100: 'cem reais', 101: 'cento e um reais', 1000: 'mil reais',
    1020: 'mil e vinte reais', 1250.5: 'mil duzentos e cinquenta reais e cinquenta centavos', 10100: 'dez mil e cem reais',
    26300: 'vinte e seis mil e trezentos reais', 47897: 'quarenta e sete mil oitocentos e noventa e sete reais',
    1000000: 'um milhão de reais', 2000001: 'dois milhões e um reais',
  }
  for (const [value, text] of Object.entries(cases)) assert.equal(valorExtenso(value), text)
  for (const bad of [0, null, undefined, '', 'x', -5]) assert.equal(valorExtenso(bad), '')
})
