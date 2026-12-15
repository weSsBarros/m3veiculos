import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildContractTemplateData, CONTRACT_TEMPLATE_TAGS, CONTRACT_SAMPLE_DATA } from '../src/utils/contractTemplateTags.js'

const build = (parts) => buildContractTemplateData({ company: {}, buyer: {}, vehicle: {}, sale: {}, ...parts })

test('marcadores: os que o sistema preenche são os da lista oficial, todos com exemplo', () => {
  const official = CONTRACT_TEMPLATE_TAGS.map((t) => t.tag).sort()
  assert.deepEqual(Object.keys(build({})).sort(), official)
  assert.deepEqual(Object.keys(CONTRACT_SAMPLE_DATA).sort(), official)
})

test('marcadores: cliente empresa só com CNPJ', () => {
  assert.equal(build({ buyer: { document: '11.222.333/0001-81' } }).cliente_empresa, 'PJ')
  assert.equal(build({ buyer: { document: '000.000.000-00' } }).cliente_empresa, '')
  assert.equal(build({}).cliente_empresa, '')
})

test('marcadores: carro da troca ligado à venda', () => {
  const data = build({ sale: { tradeIn: { brand: 'VW', model: 'Gol', version: '', year: 2015, color: 'Branco', plate: 'XYZ9A87', chassis: '9BW', renavam: '1' } } })
  assert.deepEqual([data.troca_modelo, data.troca_ano, data.troca_cor, data.troca_placa, data.troca_chassi, data.troca_renavam], ['VW Gol', '2015', 'Branco', 'XYZ9A87', '9BW', '1'])
})
