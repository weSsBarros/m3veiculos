import { formatCurrency } from './carFormat.js'
import { paymentTags } from './salePayments.js'
import { financingTags } from './financingContract.js'
import { personTypeOf } from './customerDocument.js'

function formatDateExtended(isoDate) {
  if (!isoDate) return ''
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

// Lista fixa de marcadores que o sistema sabe preencher num modelo .docx
// enviado pela loja. Documentada na tela de "Modelos de contrato" pro admin
// copiar pro Word.
export const CONTRACT_TEMPLATE_TAGS = [
  { tag: 'loja_nome', label: 'Nome da loja' },
  { tag: 'loja_cnpj', label: 'CNPJ da loja' },
  { tag: 'loja_endereco', label: 'Endereço da loja' },
  { tag: 'loja_telefone', label: 'Telefone da loja' },
  { tag: 'loja_email', label: 'E-mail da loja' },
  { tag: 'loja_cidade', label: 'Cidade/UF da loja (foro)' },
  { tag: 'cliente_nome', label: 'Nome do cliente' },
  { tag: 'cliente_cpf', label: 'CPF ou CNPJ do cliente' },
  { tag: 'cliente_rg', label: 'RG do cliente' },
  { tag: 'cliente_endereco', label: 'Endereço do cliente' },
  { tag: 'cliente_telefone', label: 'Telefone do cliente' },
  { tag: 'cliente_email', label: 'E-mail do cliente' },
  { tag: 'cliente_empresa', label: 'Só se o cliente for empresa (CNPJ): use {#cliente_empresa}texto{/cliente_empresa}' },
  { tag: 'carro_marca', label: 'Marca do carro' },
  { tag: 'carro_modelo', label: 'Modelo do carro' },
  { tag: 'carro_versao', label: 'Versão do carro' },
  { tag: 'carro_ano', label: 'Ano/Modelo do carro' },
  { tag: 'carro_cor', label: 'Cor do carro' },
  { tag: 'carro_km', label: 'Quilometragem' },
  { tag: 'carro_placa', label: 'Placa' },
  { tag: 'carro_chassi', label: 'Chassi' },
  { tag: 'carro_renavam', label: 'Renavam' },
  { tag: 'preco', label: 'Preço de venda' },
  { tag: 'forma_pagamento', label: 'Forma de pagamento' },
  { tag: 'detalhes_pagamento', label: 'Detalhes do pagamento' },
  // Venda com vários pagamentos (14/10/2026): o valor de cada forma
  { tag: 'pagamento_a_vista', label: 'Pago à vista (dinheiro, PIX, transferência, débito)' },
  { tag: 'pagamento_financiado', label: 'Valor financiado pelo banco' },
  { tag: 'banco_financiamento', label: 'Banco do financiamento' },
  { tag: 'parcelas_financiamento', label: 'Parcelas do financiamento' },
  { tag: 'pagamento_cartao', label: 'Pago no cartão de crédito' },
  { tag: 'veiculo_troca', label: 'Veículo recebido na troca' },
  { tag: 'valor_troca', label: 'Valor do veículo na troca' },
  // Carro da troca ligado à venda (15/12/2026)
  { tag: 'troca_modelo', label: 'Carro da troca: marca, modelo e versão' },
  { tag: 'troca_ano', label: 'Carro da troca: ano/modelo' },
  { tag: 'troca_cor', label: 'Carro da troca: cor' },
  { tag: 'troca_placa', label: 'Carro da troca: placa' },
  { tag: 'troca_chassi', label: 'Carro da troca: chassi' },
  { tag: 'troca_renavam', label: 'Carro da troca: Renavam' },
  // Venda parcelada pela loja (17/11/2026): o financiamento do Financeiro dos clientes
  { tag: 'financiamento_entrada', label: 'Financiamento da loja: entrada' },
  { tag: 'financiamento_valor', label: 'Financiamento da loja: valor financiado' },
  { tag: 'financiamento_parcelas', label: 'Financiamento da loja: número de parcelas' },
  { tag: 'financiamento_parcela_valor', label: 'Financiamento da loja: valor de cada parcela' },
  { tag: 'financiamento_juros_mes', label: 'Financiamento da loja: juros ao mês (%)' },
  { tag: 'financiamento_juros_ano', label: 'Financiamento da loja: juros ao ano (%)' },
  { tag: 'financiamento_primeiro_vencimento', label: 'Financiamento da loja: 1º vencimento' },
  { tag: 'financiamento_ultimo_vencimento', label: 'Financiamento da loja: último vencimento' },
  { tag: 'financiamento_dia_vencimento', label: 'Financiamento da loja: dia do vencimento' },
  { tag: 'financiamento_soma_parcelas', label: 'Financiamento da loja: soma das parcelas' },
  { tag: 'financiamento_total', label: 'Financiamento da loja: total a prazo (entrada + parcelas)' },
  { tag: 'financiamento_multa', label: 'Financiamento da loja: multa por atraso (%)' },
  { tag: 'financiamento_juros_atraso', label: 'Financiamento da loja: juros por atraso (% ao mês)' },
  { tag: 'financiamento_tabela', label: 'Financiamento da loja: tabela das parcelas (uma por linha)' },
  { tag: 'financiamento_tabela_extenso', label: 'Financiamento da loja: parcelas com valor e vencimento por extenso (uma por linha)' },
  { tag: 'data_venda', label: 'Data da venda (por extenso)' },
  { tag: 'cidade', label: 'Cidade/UF do contrato' },
  { tag: 'observacoes', label: 'Observações adicionais' },
  // Entrada do veículo (cadastro do carro): o dono do carro e a entrada.
  // Nos modelos de entrada, os campos do cliente também trazem o dono.
  { tag: 'proprietario_nome', label: 'Dono do carro: nome (entrada)' },
  { tag: 'proprietario_cpf', label: 'Dono do carro: CPF/CNPJ (entrada)' },
  { tag: 'proprietario_rg', label: 'Dono do carro: RG (entrada)' },
  { tag: 'proprietario_endereco', label: 'Dono do carro: endereço (entrada)' },
  { tag: 'proprietario_telefone', label: 'Dono do carro: telefone (entrada)' },
  { tag: 'proprietario_email', label: 'Dono do carro: e-mail (entrada)' },
  { tag: 'tipo_entrada', label: 'Tipo de entrada (compra, consignação ou repasse)' },
  { tag: 'valor_entrada', label: 'Valor da entrada (compra ou valor do dono no consignado)' },
  { tag: 'data_entrada', label: 'Data de entrada (por extenso)' },
]

// Tags que só os modelos de entrada usam (ficam vazias no contrato de venda)
const ENTRY_TAG_KEYS = ['proprietario_nome', 'proprietario_cpf', 'proprietario_rg', 'proprietario_endereco', 'proprietario_telefone', 'proprietario_email', 'tipo_entrada', 'valor_entrada', 'data_entrada']
const ENTRY_TYPE_TEXT = { showroom: 'compra pela loja', consignado: 'consignação', repasse: 'repasse' }

// Dados fictícios da prévia do editor de modelos
export const CONTRACT_SAMPLE_DATA = {
  loja_nome: 'Loja Exemplo Veículos',
  loja_cnpj: '00.000.000/0001-00',
  loja_endereco: 'Av. Exemplo, 100, Centro',
  loja_telefone: '(98) 90000-0000',
  loja_email: 'contato@lojaexemplo.com.br',
  loja_cidade: 'São Luís/MA',
  cliente_nome: 'Maria Exemplo da Silva',
  cliente_cpf: '000.000.000-00',
  cliente_rg: '0000000',
  cliente_endereco: 'Rua Exemplo, 10, Bairro Exemplo',
  cliente_telefone: '(98) 90000-0001',
  cliente_email: 'maria@exemplo.com',
  cliente_empresa: '',
  carro_marca: 'Toyota',
  carro_modelo: 'Corolla',
  carro_versao: 'XEi 2.0',
  carro_ano: '2022/2023',
  carro_cor: 'Prata',
  carro_km: '45.000',
  carro_placa: 'ABC1D23',
  carro_chassi: '9BR000000P0000000',
  carro_renavam: '00000000000',
  preco: 'R$ 98.900,00',
  forma_pagamento: 'R$ 20.000,00 via PIX; R$ 63.900,00 financiados pelo Banco Exemplo em 48 parcelas; e veículo usado recebido como parte do pagamento (VW Gol 1.0 2015, placa XYZ9A87), avaliado em R$ 15.000,00',
  detalhes_pagamento: 'Entrada de R$ 20.000,00 + saldo financiado',
  pagamento_a_vista: 'R$ 20.000,00',
  pagamento_financiado: 'R$ 63.900,00',
  banco_financiamento: 'Banco Exemplo',
  parcelas_financiamento: '48',
  pagamento_cartao: '',
  veiculo_troca: 'VW Gol 1.0 2015, placa XYZ9A87',
  valor_troca: 'R$ 15.000,00',
  troca_modelo: 'VW Gol 1.0',
  troca_ano: '2014/2015',
  troca_cor: 'Branco',
  troca_placa: 'XYZ9A87',
  troca_chassi: '9BW000000F0000000',
  troca_renavam: '00000000001',
  financiamento_entrada: 'R$ 20.000,00',
  financiamento_valor: 'R$ 78.900,00',
  financiamento_parcelas: '3',
  financiamento_parcela_valor: 'R$ 26.300,00',
  financiamento_juros_mes: '0',
  financiamento_juros_ano: '0',
  financiamento_primeiro_vencimento: '05/11/2026',
  financiamento_ultimo_vencimento: '05/01/2027',
  financiamento_dia_vencimento: '5',
  financiamento_soma_parcelas: 'R$ 78.900,00',
  financiamento_total: 'R$ 98.900,00',
  financiamento_multa: '2',
  financiamento_juros_atraso: '1',
  financiamento_tabela: '1ª parcela: R$ 26.300,00, vence em 05/11/2026\n2ª parcela: R$ 26.300,00, vence em 05/12/2026\n3ª parcela: R$ 26.300,00, vence em 05/01/2027',
  financiamento_tabela_extenso: '1. R$ 26.300,00 (vinte e seis mil e trezentos reais), vencimento: 5 de novembro de 2026;\n2. R$ 26.300,00 (vinte e seis mil e trezentos reais), vencimento: 5 de dezembro de 2026;\n3. R$ 26.300,00 (vinte e seis mil e trezentos reais), vencimento: 5 de janeiro de 2027;',
  data_venda: '5 de outubro de 2026',
  cidade: 'São Luís/MA',
  observacoes: 'Exemplo de observação.',
  proprietario_nome: 'João Exemplo Pereira',
  proprietario_cpf: '000.000.000-01',
  proprietario_rg: '0000001',
  proprietario_endereco: 'Rua Exemplo, 20, Bairro Exemplo',
  proprietario_telefone: '(98) 90000-0002',
  proprietario_email: 'joao@exemplo.com',
  tipo_entrada: 'consignação',
  valor_entrada: 'R$ 85.000,00',
  data_entrada: '5 de outubro de 2026',
}

// Prévia com tudo vazio: mostra as linhas em branco e o que some sem dado
export const CONTRACT_EMPTY_DATA = Object.fromEntries(CONTRACT_TEMPLATE_TAGS.map((t) => [t.tag, '']))

// Carro recebido na troca (sale.tradeIn): vazio quando a venda não tem carro ligado
function tradeInTags(car) {
  return {
    troca_modelo: [car?.brand, car?.model, car?.version].filter(Boolean).join(' '),
    troca_ano: String(car?.modelYear || car?.year || ''),
    troca_cor: car?.color || '',
    troca_placa: car?.plate || '',
    troca_chassi: car?.chassis || '',
    troca_renavam: car?.renavam || '',
  }
}

export function buildContractTemplateData({ company, buyer, vehicle, sale }) {
  return {
    loja_nome: company.name || '',
    loja_cnpj: company.document || '',
    loja_endereco: company.address || '',
    loja_telefone: company.phone || '',
    loja_email: company.email || '',
    // Foro: cidade dos dados fiscais; contrato salvo antes usa a cidade do contrato
    loja_cidade: company.city || sale.city || '',
    cliente_nome: buyer.name || '',
    cliente_cpf: buyer.document || '',
    cliente_rg: buyer.rg || '',
    cliente_endereco: buyer.address || '',
    cliente_telefone: buyer.phone || '',
    cliente_email: buyer.email || '',
    // Só liga o trecho no modelo. 2 letras: o "salvar como modelo" ignora valores curtos
    cliente_empresa: personTypeOf(buyer.document || '') === 'pj' ? 'PJ' : '',
    carro_marca: vehicle.brand || '',
    carro_modelo: vehicle.model || '',
    carro_versao: vehicle.version || '',
    carro_ano: vehicle.modelYear || vehicle.year || '',
    carro_cor: vehicle.color || '',
    carro_km: vehicle.km != null && vehicle.km !== '' ? Number(vehicle.km).toLocaleString('pt-BR') : '',
    carro_placa: vehicle.plate || '',
    carro_chassi: vehicle.chassis || '',
    carro_renavam: vehicle.renavam || '',
    // Carro sem preço (comum na entrada) fica com a linha em branco
    preco: sale.price != null && sale.price !== '' ? formatCurrency(Number(sale.price)) : '',
    forma_pagamento: sale.paymentMethod || '',
    detalhes_pagamento: sale.paymentDetails || '',
    // Valor de cada forma de pagamento (sale.paymentParts: utils/salePayments.js)
    ...paymentTags(sale.paymentParts || []),
    ...tradeInTags(sale.tradeIn),
    // Financiamento da loja (sale.financing: utils/financingContract.js financingSnapshot)
    ...financingTags(sale.financing || null),
    data_venda: formatDateExtended(sale.date),
    cidade: sale.city || '',
    observacoes: sale.notes || '',
    ...Object.fromEntries(ENTRY_TAG_KEYS.map((key) => [key, ''])),
  }
}

// Contrato da entrada do veículo (cadastro do carro): o dono do carro entra
// como proprietário e também como cliente. entry: { type, value, date }.
export function buildEntryTemplateData({ company, owner, vehicle, entry }) {
  const person = owner || {}
  const ownerFields = {
    name: person.name || '',
    document: person.document || '',
    rg: person.rg || '',
    address: person.address || '',
    phone: person.phone || '',
    email: person.email || '',
  }
  const base = buildContractTemplateData({
    company,
    buyer: ownerFields,
    vehicle,
    sale: { price: vehicle.price, paymentMethod: '', paymentDetails: '', date: '', city: '', notes: '' },
  })
  return {
    ...base,
    preco: vehicle.price ? formatCurrency(vehicle.price) : '',
    proprietario_nome: ownerFields.name,
    proprietario_cpf: ownerFields.document,
    proprietario_rg: ownerFields.rg,
    proprietario_endereco: ownerFields.address,
    proprietario_telefone: ownerFields.phone,
    proprietario_email: ownerFields.email,
    tipo_entrada: ENTRY_TYPE_TEXT[entry.type] || '',
    valor_entrada: entry.value ? formatCurrency(entry.value) : '',
    data_entrada: formatDateExtended(entry.date),
  }
}
