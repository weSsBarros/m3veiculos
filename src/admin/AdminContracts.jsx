import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { fetchCompanySettings } from '../lib/companyApi.js'
import { DEFAULT_BANKS } from '../utils/payment.js'
import PaymentFields from './PaymentFields.jsx'
import { EMPTY_PART, partsFromSale, normalizeParts, paymentsText } from '../utils/salePayments.js'
import { parseMoneyBR } from '../utils/financing.js'
import { fetchSaleByCar } from '../lib/salesApi.js'
import { fetchFinancing, fetchFinancings } from '../lib/financingApi.js'
import { financingSnapshot } from '../utils/financingContract.js'
import { Link, useSearchParams } from 'react-router-dom'
import { RefreshCcw, FileDown, FileText, Settings, PenLine, PencilLine, RotateCcw, Plus, Check } from 'lucide-react'
import { fetchAllCarsAdmin, fetchSellerCars } from '../lib/carsApi.js'
import { useAuth } from '../context/AuthContext.jsx'
import { fetchAllCustomers } from '../lib/customersApi.js'
import { fetchContractsAdmin, createContract } from '../lib/contractsApi.js'
import { fetchAllContractTemplates, downloadContractTemplateFile, uploadContractTemplate, uploadEditedContractFile } from '../lib/contractTemplatesApi.js'
import { formatCurrency, formatCurrencyCents, carStatusLabel, parseIntBR, formatDateBR as formatDate, slugify } from '../utils/carFormat.js'
import { buildContractTitle, buildContractParagraphs, buildContractSignatures } from '../utils/contractTemplate.js'
import { buildReceiptTitle, buildReceiptParagraphs, buildReceiptSignatures } from '../utils/receiptTemplate.js'
import { buildContractTemplateData } from '../utils/contractTemplateTags.js'
import { generateContractPdf } from '../utils/contractPdf.js'
import { generateContractDocx } from '../utils/contractDocx.js'
import { fillContractTemplateBlob, downloadBlob, DOCX_MIME } from '../utils/fillContractTemplate.js'
import { contractTextToTemplate } from '../utils/contractTextTemplate.js'
import DocxPreview from '../components/DocxPreview.jsx'
import { loadContractLogo } from '../utils/contractLogo.js'
import { loadStoredCompany, saveStoredCompany } from '../utils/contractCompany.js'
import { companyFromFiscal } from '../utils/fiscal.js'
import { downloadSavedContract, buildSavedContractFile, savedContractTitle } from '../utils/contractDownload.js'
import { fetchSignatureRequests, refreshSignatures } from '../lib/signaturesApi.js'
import { latestByContract, pendingToRefresh } from '../utils/signatures.js'
import SignatureDialog from './SignatureDialog.jsx'
import SignatureStatus from './SignatureStatus.jsx'
import DateInputBR from '../components/DateInputBR.jsx'
import { MoneyInput, KmInput } from '../components/NumberInputs.jsx'
import AnoModeloInput from '../components/AnoModeloInput.jsx'
import './admin.css'

// O editor de modelos só carrega quando alguém edita o texto de um contrato de modelo próprio
const ContractTemplateEditor = lazy(() => import('./ContractTemplateEditor.jsx'))

const EMPTY_BUYER = { name: '', document: '', rg: '', address: '', phone: '', email: '' }
const EMPTY_VEHICLE = { brand: '', model: '', version: '', year: '', modelYear: '', color: '', km: '', plate: '', chassis: '', renavam: '' }
const CONTRACT_PAYMENT = [{ ...EMPTY_PART, method: 'a_vista' }]
const EMPTY_SALE = { price: '', paymentDetails: '', date: new Date().toISOString().slice(0, 10), city: '', notes: '' }
const moneyInput = (value) => (value != null && value !== '' ? String(value).replace('.', ',') : '')

function vehicleFromCar(car) {
  return {
    brand: car.brand,
    model: car.model,
    version: car.version,
    year: car.year,
    modelYear: car.modelYear,
    color: car.color,
    km: car.km,
    plate: car.plate || '',
    chassis: car.chassis || '',
    renavam: car.renavam || '',
  }
}

// Formas de pagamento a partir do financiamento da loja (carro sem venda registrada)
function partsFromFinancing(financing) {
  const parts = []
  if (financing.downPayment > 0) parts.push({ ...EMPTY_PART, method: 'a_vista', amount: moneyInput(financing.downPayment) })
  parts.push({ ...EMPTY_PART, method: 'financiamento_proprio', amount: moneyInput(financing.financedAmount), installments: String(financing.installmentsCount || '') })
  return parts
}

export default function AdminContracts() {
  const { isAdmin, isStaff, canManageCustomerFinance } = useAuth()
  const [searchParams] = useSearchParams()
  const preselectCarId = searchParams.get('carro')
  // Vindo do Financeiro dos clientes ("Gerar contrato"): carro, cliente e o financiamento
  const preselectFinancingId = searchParams.get('financiamento')
  const financingPreselected = useRef(false)
  // Financiamento da loja do carro escolhido (17/11/2026): as parcelas entram no contrato
  const [carFinancings, setCarFinancings] = useState([])
  const [financingId, setFinancingId] = useState('')
  const [includeFinancing, setIncludeFinancing] = useState(true)
  const [cars, setCars] = useState([])
  const [contracts, setContracts] = useState([])
  const [customers, setCustomers] = useState([])
  const [templates, setTemplates] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [generating, setGenerating] = useState(false)

  const [selectedCarId, setSelectedCarId] = useState('')
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  const [documentType, setDocumentType] = useState('contrato')
  const [company, setCompany] = useState(loadStoredCompany)
  const [buyer, setBuyer] = useState(EMPTY_BUYER)
  const [vehicle, setVehicle] = useState(EMPTY_VEHICLE)
  const [sale, setSale] = useState(EMPTY_SALE)
  // Formas de pagamento (14/10/2026: várias por venda; utils/salePayments.js)
  // Sem venda registrada, o contrato começa "à vista" (como antes)
  const [payParts, setPayParts] = useState(CONTRACT_PAYMENT)
  // Carro da troca ligado à venda (placa, chassi, cor... nos marcadores troca_*)
  const [tradeInCar, setTradeInCar] = useState(null)
  // Texto editado antes de emitir: parágrafos do modelo do sistema (customText,
  // com o texto de quando começou, para avisar se os dados mudarem depois) ou o
  // Word do modelo próprio (editedDocx); pergunta de salvar como modelo novo
  const [customText, setCustomText] = useState(null)
  const [textBase, setTextBase] = useState(null)
  const [editingText, setEditingText] = useState(false)
  const [textDraft, setTextDraft] = useState([])
  const [editedDocx, setEditedDocx] = useState(null)
  const [editorSource, setEditorSource] = useState(null)
  const [saveAsTemplate, setSaveAsTemplate] = useState(null)
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [savedTemplate, setSavedTemplate] = useState(null)
  const [notice, setNotice] = useState('')
  const [logo, setLogo] = useState(null)
  const [banks, setBanks] = useState(DEFAULT_BANKS)
  const [templatePreview, setTemplatePreview] = useState({ blob: null, error: '', loading: false })
  const templateFiles = useRef(new Map())
  // Assinatura digital (seção 53): envios dos contratos e o contrato sendo enviado
  const [signRequests, setSignRequests] = useState([])
  const [signing, setSigning] = useState(null)

  useEffect(() => {
    loadContractLogo().then(setLogo)
    fetchCompanySettings()
      .then((settings) => {
        setBanks(settings.bankList)
        // Dados fiscais da loja (Configurações) passam na frente do que ficou neste navegador
        const official = companyFromFiscal(settings.fiscal, settings.name)
        if (official) setCompany(official)
      })
      .catch(() => {})
  }, [])

  // Texto da forma de pagamento: "R$ 20.000,00 via PIX; R$ 50.000,00 financiados pelo BV..."
  const paymentParts = useMemo(() => normalizeParts(payParts, parseMoneyBR), [payParts])
  const paymentText = paymentsText(paymentParts)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const [carsData, contractsData, customersData, templatesData] = await Promise.all([
        isStaff ? fetchAllCarsAdmin() : fetchSellerCars(),
        fetchContractsAdmin(),
        fetchAllCustomers(),
        fetchAllContractTemplates(),
      ])
      setCars(carsData)
      setContracts(contractsData)
      setCustomers(customersData)
      // Modelos de entrada ficam no cadastro do carro
      setTemplates(templatesData.filter((t) => t.kind !== 'entrada'))
      loadSignatures()
    } catch (err) {
      setError(err.message || 'Erro ao carregar os contratos.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Envios para assinar; os que aguardam são conferidos na Autentique em segundo plano
  async function loadSignatures() {
    try {
      const list = await fetchSignatureRequests({ kind: 'venda' })
      setSignRequests(list)
      const ids = pendingToRefresh(list)
      if (ids.length) refreshSignatures(ids).then((updated) => updated.forEach(updateSignature)).catch(() => {})
    } catch {
      setSignRequests([])
    }
  }

  function updateSignature(updated) {
    setSignRequests((prev) => [updated, ...prev.filter((r) => r.id !== updated.id)])
  }

  const signatureByContract = useMemo(() => latestByContract(signRequests), [signRequests])

  // Vindo do estoque do vendedor ("Gerar contrato"): já seleciona o carro
  useEffect(() => {
    if (!preselectCarId || selectedCarId || cars.length === 0) return
    if (cars.some((c) => c.id === preselectCarId)) handleSelectCar(preselectCarId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cars, preselectCarId])

  function updateCompany(field, value) {
    setCompany((prev) => ({ ...prev, [field]: value }))
  }

  function updateBuyer(field, value) {
    setBuyer((prev) => ({ ...prev, [field]: value }))
  }

  function updateVehicle(field, value) {
    setVehicle((prev) => ({ ...prev, [field]: value }))
  }

  function updateSale(field, value) {
    setSale((prev) => ({ ...prev, [field]: value }))
  }

  // preferFinancing: o financiamento que veio no link (fica escolhido, mesmo cancelado)
  function handleSelectCar(carId, { preferFinancing = null } = {}) {
    setSelectedCarId(carId)
    setCarFinancings(preferFinancing ? [preferFinancing] : [])
    setFinancingId(preferFinancing?.id || '')
    const car = cars.find((c) => c.id === carId)
    if (!car) return
    setVehicle(vehicleFromCar(car))
    setSale((prev) => ({ ...prev, price: car.price ?? '' }))
    setPayParts(CONTRACT_PAYMENT)
    setTradeInCar(null)
    if (car.customerId) handleSelectCustomer(car.customerId)
    // Carro já vendido: valor, data, formas de pagamento e o carro da troca vêm da venda;
    // com financiamento da loja, as parcelas dele (quem cuida do financeiro dos clientes)
    Promise.all([
      fetchSaleByCar(car.id),
      canManageCustomerFinance ? fetchFinancings({ carId: car.id }).catch(() => []) : Promise.resolve([]),
    ])
      .then(([found, financingList]) => {
        const list = financingList.filter((f) => f.status === 'ativo' || f.id === preferFinancing?.id)
        const chosen = list.find((f) => f.id === preferFinancing?.id) || list[0] || null
        setCarFinancings(list)
        setFinancingId(chosen?.id || '')
        if (!found) {
          if (chosen) {
            setPayParts(partsFromFinancing(chosen))
            if (chosen.vehiclePrice) setSale((prev) => ({ ...prev, price: Math.round(chosen.vehiclePrice) }))
          }
          return
        }
        const fromSale = partsFromSale(found)
        const parts = fromSale.length === 1 && !fromSale[0].amount && !found.paymentMethod ? [] : fromSale
        if (found.tradeInCarId || found.tradeInValue) {
          const t = cars.find((c) => c.id === found.tradeInCarId)
          if (t) setTradeInCar(vehicleFromCar(t))
          const description = t ? [t.brand, t.model, t.version, t.modelYear, t.plate ? `placa ${t.plate.toUpperCase()}` : ''].filter(Boolean).join(' ') : ''
          parts.push({ ...EMPTY_PART, method: 'troca', amount: found.tradeInValue != null ? String(found.tradeInValue).replace('.', ',') : '', note: description })
        }
        setPayParts(parts.length ? parts : CONTRACT_PAYMENT)
        setSale((prev) => ({ ...prev, price: found.salePrice ?? prev.price, date: found.saleDate || prev.date }))
      })
      .catch(() => {})
  }

  // Link do Financeiro dos clientes: escolhe o carro (ou preenche o veículo descrito no
  // financiamento, quando ele não tem carro do estoque) e o cliente
  useEffect(() => {
    if (!preselectFinancingId || !canManageCustomerFinance || financingPreselected.current || loading) return
    financingPreselected.current = true
    fetchFinancing(preselectFinancingId)
      .then((fin) => {
        if (fin.carId && cars.some((c) => c.id === fin.carId)) {
          handleSelectCar(fin.carId, { preferFinancing: fin })
        } else {
          setSelectedCarId('')
          setCarFinancings([fin])
          setFinancingId(fin.id)
          setVehicle({ ...EMPTY_VEHICLE, model: fin.vehicleLabel || '', plate: fin.vehiclePlate || '' })
          setPayParts(partsFromFinancing(fin))
          setSale((prev) => ({ ...prev, price: fin.vehiclePrice ? Math.round(fin.vehiclePrice) : prev.price }))
        }
        if (fin.customerId) handleSelectCustomer(fin.customerId)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectFinancingId, canManageCustomerFinance, loading, cars])

  const selectedFinancing = carFinancings.find((f) => f.id === financingId) || null

  function handleSelectCustomer(customerId) {
    setSelectedCustomerId(customerId)
    const customer = customers.find((c) => c.id === customerId)
    if (!customer) return
    setBuyer({
      name: customer.name,
      document: customer.document || '',
      rg: customer.rg || '',
      address: customer.address || '',
      phone: customer.phone || '',
      email: customer.email || '',
    })
  }

  const contractData = useMemo(
    () => ({
      company,
      buyer,
      vehicle,
      sale: {
        ...sale,
        paymentMethod: paymentText,
        paymentParts,
        // Só enquanto a troca estiver nas formas de pagamento
        tradeIn: paymentParts.some((p) => p.method === 'troca') ? tradeInCar : null,
        price: parseIntBR(sale.price) || 0,
        financing: includeFinancing && selectedFinancing && documentType !== 'recibo' ? financingSnapshot(selectedFinancing) : null,
      },
    }),
    [company, buyer, vehicle, sale, paymentText, paymentParts, tradeInCar, includeFinancing, selectedFinancing, documentType]
  )

  const isReceipt = documentType === 'recibo'
  const paragraphs = useMemo(
    () => (isReceipt ? buildReceiptParagraphs(contractData) : buildContractParagraphs(contractData)),
    [contractData, isReceipt]
  )
  const title = isReceipt ? buildReceiptTitle() : buildContractTitle()
  const signatures = useMemo(
    () => (isReceipt ? buildReceiptSignatures(contractData) : buildContractSignatures(contractData)),
    [contractData, isReceipt]
  )

  const selectedTemplate = !isReceipt ? templates.find((t) => t.id === selectedTemplateId) || null : null
  const effectiveParagraphs = !selectedTemplate && customText ? customText : paragraphs
  const textStale = Boolean(!selectedTemplate && customText && textBase && JSON.stringify(textBase) !== JSON.stringify(paragraphs))

  // Arquivo do modelo (baixado uma vez por modelo)
  async function templateFile(template) {
    if (!templateFiles.current.has(template.filePath)) {
      templateFiles.current.set(template.filePath, await downloadContractTemplateFile(template.filePath))
    }
    return templateFiles.current.get(template.filePath)
  }

  // Prévia do modelo próprio: o Word preenchido com o que está no formulário
  useEffect(() => {
    if (!selectedTemplate) {
      setTemplatePreview({ blob: null, error: '', loading: false })
      return
    }
    let cancelled = false
    setTemplatePreview((p) => ({ ...p, loading: true, error: '' }))
    const timer = setTimeout(async () => {
      try {
        const file = editedDocx?.templateId === selectedTemplate.id ? editedDocx.buffer : await templateFile(selectedTemplate)
        const blob = await fillContractTemplateBlob(file, buildContractTemplateData(contractData))
        if (!cancelled) setTemplatePreview({ blob, error: '', loading: false })
      } catch (err) {
        if (!cancelled) setTemplatePreview({ blob: null, error: 'Não foi possível montar a prévia: ' + (err.message || err), loading: false })
      }
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplate, contractData, editedDocx])

  function validate() {
    if (!company.name || !company.document) return 'Preencha nome e CNPJ/CPF da empresa vendedora.'
    if (!buyer.name || !buyer.document) return 'Preencha nome e CPF ou CNPJ do comprador.'
    if (!vehicle.brand || !vehicle.model) return 'Selecione ou preencha o veículo.'
    if (!sale.price || Number(sale.price) <= 0) return 'Informe o preço de venda.'
    if (!sale.city) return 'Informe a cidade para o contrato.'
    return ''
  }

  async function saveContractRecord(template = null) {
    saveStoredCompany(company)
    // Word editado só para este contrato: vai para o Storage e o contrato aponta para ele
    const edited = template && editedDocx?.templateId === template.id ? editedDocx : null
    const filePath = edited ? await uploadEditedContractFile(edited.buffer) : template?.filePath || null
    const saved = await createContract({
      templateId: template?.id || null,
      templateFilePath: filePath,
      customText: !template && customText ? customText : null,
      carId: selectedCarId || null,
      // Fica na ficha do cliente (Clientes → Ficha e contratos)
      customerId: selectedCustomerId || null,
      documentType,
      company,
      buyer,
      // Retrato: o "Baixar" do histórico e a assinatura saem com os mesmos pagamentos e troca
      vehicle: { ...vehicle, paymentParts, tradeIn: contractData.sale.tradeIn },
      salePrice: parseIntBR(sale.price),
      paymentMethod: paymentText,
      paymentDetails: sale.paymentDetails,
      saleDate: sale.date,
      saleCity: sale.city,
      notes: sale.notes,
      financing: contractData.sale.financing,
    })
    setContracts((prev) => [saved, ...prev])
    return saved
  }

  async function persistAndSave(fn, filename) {
    const validationError = validate()
    if (validationError) {
      alert(validationError)
      return
    }
    setGenerating(true)
    try {
      await fn({ title, paragraphs: effectiveParagraphs, signatures, filename, logo })
      await saveContractRecord()
    } catch (err) {
      alert('Não foi possível gerar o contrato: ' + err.message)
    } finally {
      setGenerating(false)
    }
  }

  function contractFilename(ext) {
    const buyerSlug = slugify(buyer.name || '') || 'documento'
    return `${isReceipt ? 'recibo' : 'contrato'}-${buyerSlug}.${ext}`
  }

  async function handleDownloadPdf() {
    await persistAndSave(generateContractPdf, contractFilename('pdf'))
  }

  async function handleDownloadDocx() {
    await persistAndSave(generateContractDocx, contractFilename('docx'))
  }

  async function handleDownloadCustomTemplate() {
    const validationError = validate()
    if (validationError) {
      alert(validationError)
      return
    }
    const template = selectedTemplate
    if (!template) return
    setGenerating(true)
    try {
      const arrayBuffer = editedDocx?.templateId === template.id ? editedDocx.buffer : await templateFile(template)
      const data = buildContractTemplateData(contractData)
      downloadBlob(await fillContractTemplateBlob(arrayBuffer, data), contractFilename('docx'))
      await saveContractRecord(template)
    } catch (err) {
      alert('Não foi possível gerar o contrato: ' + err.message)
    } finally {
      setGenerating(false)
    }
  }

  // Guarda o contrato (sem baixar) e abre o envio para assinatura
  async function handleSendForSignature() {
    const validationError = validate()
    if (validationError) {
      alert(validationError)
      return
    }
    setGenerating(true)
    try {
      setSigning(await saveContractRecord(selectedTemplate))
    } catch (err) {
      alert('Não foi possível gerar o contrato: ' + err.message)
    } finally {
      setGenerating(false)
    }
  }

  // Editar o texto antes de emitir (14/10/2026): no modelo do sistema, os
  // parágrafos viram caixas de texto; no modelo próprio, abre o editor de modelos
  // só para este contrato. Ao terminar, o admin pode salvar como modelo novo.
  function editedDocxFor(template) {
    return template && editedDocx?.templateId === template.id ? editedDocx : null
  }

  async function startEditText() {
    setNotice('')
    setSavedTemplate(null)
    if (selectedTemplate) {
      try {
        const buffer = editedDocxFor(selectedTemplate)?.buffer || (await templateFile(selectedTemplate))
        setEditorSource({ template: selectedTemplate, buffer: buffer.slice(0) })
      } catch (err) {
        alert('Não foi possível abrir o modelo: ' + (err.message || err))
      }
      return
    }
    setTextDraft([...effectiveParagraphs])
    if (!customText) setTextBase(paragraphs)
    setEditingText(true)
  }

  function finishEditText() {
    const cleaned = textDraft.map((p) => p.replace(/\s+$/g, '')).filter((p) => p.trim())
    setCustomText(cleaned.length ? cleaned : null)
    setEditingText(false)
    setNotice(`Texto editado: vale só para este ${isReceipt ? 'recibo' : 'contrato'}.`)
    if (isAdmin && cleaned.length && !isReceipt) setSaveAsTemplate({ source: 'texto', name: 'Contrato de compra e venda (editado)', paragraphs: cleaned })
  }

  function resetEditedText() {
    setCustomText(null)
    setTextBase(null)
    setEditedDocx(null)
    setNotice('')
  }

  async function submitSaveAsTemplate(e) {
    e.preventDefault()
    const name = saveAsTemplate.name.trim()
    if (!name) return
    setSavingTemplate(true)
    try {
      let body
      if (saveAsTemplate.source === 'docx') {
        body = saveAsTemplate.buffer
      } else {
        const tpl = contractTextToTemplate({ paragraphs: saveAsTemplate.paragraphs, signatures }, buildContractTemplateData(contractData))
        body = await generateContractDocx({ title, paragraphs: tpl.paragraphs, signatures: tpl.signatures, logo, asBlob: true })
      }
      const file = new File([body], `${slugify(name) || 'modelo'}.docx`, { type: DOCX_MIME })
      const created = await uploadContractTemplate(name, file, 'venda')
      setTemplates((prev) => [created, ...prev])
      setSaveAsTemplate(null)
      setSavedTemplate(created)
    } catch (err) {
      alert('Não foi possível salvar o modelo: ' + (err.message || err))
    } finally {
      setSavingTemplate(false)
    }
  }

  async function redownload(contract, format) {
    await downloadSavedContract(contract, format, logo)
  }

  return (
    <div className="admin-page">
      <div className="admin-page-head">
        <div>
          <h1>Contratos</h1>
          <p>Gere o contrato de venda ou o recibo, preenchidos automaticamente a partir dos dados do carro</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={load}>
          <RefreshCcw size={15} /> Atualizar
        </button>
      </div>

      <p className="admin-form-hint">
        {isReceipt
          ? 'Recibo interno de venda — não é assessoria jurídica nem substitui a Nota Fiscal Eletrônica (NF-e).'
          : 'Modelo padrão de contrato particular de compra e venda de veículo usado — não é assessoria jurídica.'}{' '}
        Vale revisar com um advogado ou contador antes de usar oficialmente.
      </p>

      {error && <p className="admin-error">{error}</p>}

      <form className="admin-form" onSubmit={(e) => e.preventDefault()}>
        <section className="admin-form-section">
          <h2>Empresa (vendedora)</h2>
          <div className="admin-form-grid">
            <label>
              Nome/Razão social
              <input value={company.name} onChange={(e) => updateCompany('name', e.target.value)} required />
            </label>
            <label>
              CNPJ
              <input value={company.document} onChange={(e) => updateCompany('document', e.target.value)} required />
            </label>
            <label>
              Endereço
              <input value={company.address} onChange={(e) => updateCompany('address', e.target.value)} />
            </label>
            <label>
              Telefone
              <input value={company.phone} onChange={(e) => updateCompany('phone', e.target.value)} />
            </label>
            <label>
              E-mail
              <input value={company.email} onChange={(e) => updateCompany('email', e.target.value)} />
            </label>
          </div>
        </section>

        <section className="admin-form-section">
          <h2>Comprador</h2>
          <div className="admin-form-grid">
            <label>
              Cliente cadastrado
              <select value={selectedCustomerId} onChange={(e) => handleSelectCustomer(e.target.value)}>
                <option value="">Selecione para preencher e guardar na ficha do cliente…</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="admin-form-grid">
            <label>
              Nome completo ou razão social
              <input value={buyer.name} onChange={(e) => updateBuyer('name', e.target.value)} required />
            </label>
            <label>
              CPF ou CNPJ
              <input value={buyer.document} onChange={(e) => updateBuyer('document', e.target.value)} required />
            </label>
            <label>
              RG
              <input value={buyer.rg} onChange={(e) => updateBuyer('rg', e.target.value)} />
            </label>
            <label>
              Endereço
              <input value={buyer.address} onChange={(e) => updateBuyer('address', e.target.value)} />
            </label>
            <label>
              Telefone
              <input value={buyer.phone} onChange={(e) => updateBuyer('phone', e.target.value)} />
            </label>
            <label>
              E-mail
              <input value={buyer.email} onChange={(e) => updateBuyer('email', e.target.value)} />
            </label>
          </div>
        </section>

        <section className="admin-form-section">
          <h2>Veículo</h2>
          <div className="admin-form-grid">
            <label>
              Carro cadastrado
              <select value={selectedCarId} onChange={(e) => handleSelectCar(e.target.value)}>
                <option value="">Selecione…</option>
                {cars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.brand} {c.model} {c.version} — {carStatusLabel(c.status)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="admin-form-grid">
            <label>
              Marca
              <input value={vehicle.brand} onChange={(e) => updateVehicle('brand', e.target.value)} required />
            </label>
            <label>
              Modelo
              <input value={vehicle.model} onChange={(e) => updateVehicle('model', e.target.value)} required />
            </label>
            <label>
              Versão
              <input value={vehicle.version} onChange={(e) => updateVehicle('version', e.target.value)} />
            </label>
            <label>
              Ano Fab./Modelo
              <AnoModeloInput value={vehicle.modelYear} onChange={(text) => updateVehicle('modelYear', text)} />
            </label>
            <label>
              Cor
              <input value={vehicle.color} onChange={(e) => updateVehicle('color', e.target.value)} />
            </label>
            <label>
              Km
              <KmInput value={vehicle.km} onChange={(v) => updateVehicle('km', v)} />
            </label>
            <label>
              Placa
              <input value={vehicle.plate} onChange={(e) => updateVehicle('plate', e.target.value)} />
            </label>
            <label>
              Chassi
              <input value={vehicle.chassis} onChange={(e) => updateVehicle('chassis', e.target.value)} />
            </label>
            <label>
              Renavam
              <input value={vehicle.renavam} onChange={(e) => updateVehicle('renavam', e.target.value)} />
            </label>
          </div>
        </section>

        <section className="admin-form-section">
          <h2>Condições da venda</h2>
          <div className="admin-form-grid">
            <label>
              Preço de venda
              <MoneyInput value={sale.price} onChange={(v) => updateSale('price', v)} required />
            </label>
            <label>
              Data da venda
              <DateInputBR value={sale.date} onChange={(iso) => updateSale('date', iso)} />
            </label>
            <label>
              Cidade/UF (para o contrato)
              <input value={sale.city} onChange={(e) => updateSale('city', e.target.value)} placeholder="Ex: São José de Ribamar/MA" required />
            </label>
          </div>
          <div className="sale-dialog-section">
            <span className="admin-field-label">Pagamento</span>
            <PaymentFields value={payParts} onChange={setPayParts} banks={banks} salePrice={parseIntBR(sale.price)} allowTradeIn />
          </div>
          {carFinancings.length > 0 && !isReceipt && (
            <div className="sale-dialog-section contract-financing">
              <span className="admin-field-label">Financiamento da loja</span>
              <label className="admin-checkbox">
                <input type="checkbox" checked={includeFinancing} onChange={(e) => setIncludeFinancing(e.target.checked)} />
                Incluir as condições e a tabela das parcelas no contrato
              </label>
              {carFinancings.length > 1 && (
                <select value={financingId} onChange={(e) => setFinancingId(e.target.value)} aria-label="Financiamento">
                  {carFinancings.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.customerName} · {f.installmentsCount}x de {formatCurrencyCents(f.installmentAmount)}
                    </option>
                  ))}
                </select>
              )}
              {selectedFinancing && (
                <span className="sale-dialog-note">
                  {selectedFinancing.installmentsCount}x de {formatCurrencyCents(selectedFinancing.installmentAmount)}, 1º vencimento em{' '}
                  {formatDate(selectedFinancing.firstDueDate)}
                  {includeFinancing
                    ? '. No modelo próprio, use os marcadores do grupo “Financiamento da loja” (ex.: {financiamento_tabela}).'
                    : '.'}
                </span>
              )}
            </div>
          )}
          <label>
            Detalhes do pagamento (opcional)
            <textarea rows={2} value={sale.paymentDetails} onChange={(e) => updateSale('paymentDetails', e.target.value)} placeholder="Ex: Entrada de R$ 10.000 + 12x de R$ 3.000 no cartão" />
          </label>
          <label>
            Observações adicionais (opcional)
            <textarea rows={3} value={sale.notes} onChange={(e) => updateSale('notes', e.target.value)} placeholder="Cláusulas extras, combinados particulares etc." />
          </label>
        </section>

        <section className="admin-form-section">
          <h2>Documento</h2>
          <div className="admin-form-grid">
            <label>
              Tipo de documento
              <select
                value={documentType}
                onChange={(e) => {
                  setDocumentType(e.target.value)
                  setSelectedTemplateId('')
                  resetEditedText()
                }}
              >
                <option value="contrato">Contrato de compra e venda</option>
                <option value="recibo">Recibo de venda</option>
              </select>
            </label>
            {!isReceipt && (
              <label>
                Modelo do contrato
                <select
                  value={selectedTemplateId}
                  onChange={(e) => {
                    setSelectedTemplateId(e.target.value)
                    resetEditedText()
                  }}
                >
                  <option value="">Modelo padrão do sistema</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {isReceipt && (
            <p className="admin-form-note">
              Comprovante interno de venda, não substitui a Nota Fiscal Eletrônica (NF-e).
            </p>
          )}
          {!isReceipt && isAdmin && (
            <Link to="/admin/contratos/modelos" className="admin-back-link admin-form-note">
              <Settings size={14} /> Gerenciar modelos de contrato
            </Link>
          )}
        </section>

        <section className="admin-form-section">
          <div className="contract-preview-head">
            <h2>Prévia do {isReceipt ? 'recibo' : 'contrato'}</h2>
            {!editingText && (
              <div className="admin-row-actions">
                {(selectedTemplate ? editedDocxFor(selectedTemplate) : customText) && (
                  <>
                    <span className="contract-edited-badge">Texto editado só neste {isReceipt ? 'recibo' : 'contrato'}</span>
                    <button type="button" className="btn btn-outline" onClick={resetEditedText}>
                      <RotateCcw size={15} /> Voltar ao texto do modelo
                    </button>
                  </>
                )}
                <button type="button" className="btn btn-outline" onClick={startEditText} disabled={generating}>
                  <PencilLine size={15} /> Editar o texto deste {isReceipt ? 'recibo' : 'contrato'}
                </button>
              </div>
            )}
          </div>
          {textStale && !editingText && (
            <p className="admin-form-note contract-stale-note">
              Os dados do formulário mudaram depois que você editou o texto, e o texto editado não acompanha.{' '}
              <button type="button" className="link-button" onClick={resetEditedText}>Refazer o texto com os dados novos</button>
            </p>
          )}
          {selectedTemplate ? (
            <DocxPreview blob={templatePreview.blob} error={templatePreview.error} loading={templatePreview.loading} />
          ) : editingText ? (
            <div className="contract-text-editor">
              <p className="admin-form-note">
                Mude o que precisar só para este {isReceipt ? 'recibo' : 'contrato'}: cada caixa é um parágrafo (deixe vazia para tirar).
                Os dados do formulário já estão no texto.
              </p>
              <h3>{title}</h3>
              {textDraft.map((p, i) => (
                <textarea
                  key={i}
                  value={p}
                  rows={Math.min(14, Math.max(2, Math.ceil(p.length / 90) + (p.match(/\n/g) || []).length))}
                  onChange={(e) => setTextDraft((list) => list.map((x, j) => (j === i ? e.target.value : x)))}
                  aria-label={`Parágrafo ${i + 1}`}
                />
              ))}
              <div className="admin-form-actions">
                <button type="button" className="btn btn-outline" onClick={() => setTextDraft((list) => [...list, ''])}>
                  <Plus size={15} /> Adicionar parágrafo no fim
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setEditingText(false)}>
                  Cancelar
                </button>
                <button type="button" className="btn btn-primary" onClick={finishEditText}>
                  <Check size={15} /> Usar este texto
                </button>
              </div>
            </div>
          ) : (
            <div className="contract-preview">
              <h3>{title}</h3>
              {effectiveParagraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          )}
          {notice && <p className="admin-success">{notice}</p>}
          {savedTemplate && (
            <p className="admin-success">
              Modelo “{savedTemplate.name}” salvo.{' '}
              <Link to={`/admin/contratos/modelos/${savedTemplate.id}`}>Abrir no editor para conferir os campos</Link>
            </p>
          )}
        </section>

        <div className="admin-form-actions">
          <button type="button" className="btn btn-outline" onClick={handleSendForSignature} disabled={generating}>
            <PenLine size={15} /> Enviar para assinatura digital
          </button>
          {selectedTemplateId ? (
            <button type="button" className="btn btn-primary" onClick={handleDownloadCustomTemplate} disabled={generating}>
              <FileText size={15} /> {generating ? 'Gerando…' : 'Baixar Word (modelo próprio)'}
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-outline" onClick={handleDownloadDocx} disabled={generating}>
                <FileText size={15} /> Baixar Word
              </button>
              <button type="button" className="btn btn-primary" onClick={handleDownloadPdf} disabled={generating}>
                <FileDown size={15} /> Baixar PDF
              </button>
            </>
          )}
        </div>
        <p className="admin-form-note">
          {selectedCustomerId
            ? 'O documento gerado fica na ficha do cliente. Pela assinatura digital, a via assinada entra lá sozinha; assinado no papel, anexe em Clientes → Ficha e contratos.'
            : 'Escolha um cliente cadastrado para o documento ficar guardado na ficha dele.'}
        </p>
      </form>

      <h2 className="admin-section-title">{isStaff ? 'Contratos gerados' : 'Seus contratos gerados'}</h2>
      {loading ? (
        <p className="admin-muted">Carregando…</p>
      ) : contracts.length === 0 ? (
        <p className="admin-muted">Nenhum contrato gerado ainda.</p>
      ) : (
        <div className="admin-table-wrap contract-history-table">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Tipo</th>
                <th>Comprador</th>
                <th>Veículo</th>
                <th>Valor</th>
                <th>Assinatura digital</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => (
                <tr key={c.id}>
                  <td>{formatDate(c.saleDate)}</td>
                  <td>{c.documentType === 'recibo' ? 'Recibo' : 'Contrato'}</td>
                  <td>{c.buyer.name}</td>
                  <td>{c.vehicle.brand} {c.vehicle.model}</td>
                  <td>{formatCurrency(c.salePrice)}</td>
                  <td>
                    {signatureByContract.get(c.id) && signatureByContract.get(c.id).status !== 'cancelado' ? (
                      <SignatureStatus request={signatureByContract.get(c.id)} onChange={updateSignature} compact />
                    ) : (
                      <button type="button" className="admin-action-btn" onClick={() => setSigning(c)}>
                        <PenLine size={15} /> {signatureByContract.get(c.id) ? 'Enviar de novo' : 'Enviar para assinar'}
                      </button>
                    )}
                  </td>
                  <td>
                    <div className="admin-row-actions">
                      {!c.templateFilePath && (
                        <button type="button" className="admin-action-btn" onClick={() => redownload(c, 'pdf')}>
                          <FileDown size={15} /> Baixar PDF
                        </button>
                      )}
                      <button type="button" className="admin-action-btn" onClick={() => redownload(c, 'docx')}>
                        <FileText size={15} /> Baixar Word
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {saveAsTemplate && (
        <div className="confirm-dialog-overlay" onClick={savingTemplate ? undefined : () => setSaveAsTemplate(null)}>
          <form className="confirm-dialog admin-form" onClick={(e) => e.stopPropagation()} onSubmit={submitSaveAsTemplate}>
            <h2>Salvar como modelo novo?</h2>
            <p>
              O texto editado também pode virar um modelo de contrato da loja, para usar de novo. Os dados deste cliente e deste carro voltam a ser
              campos (o modelo novo abre no editor para você conferir). Se não quiser, o texto vale só para este {isReceipt ? 'recibo' : 'contrato'}.
            </p>
            <label>
              Nome do modelo
              <input value={saveAsTemplate.name} maxLength={80} onChange={(e) => setSaveAsTemplate((s) => ({ ...s, name: e.target.value }))} required />
            </label>
            <div className="confirm-dialog-actions">
              <button type="submit" className="btn btn-primary btn-block" disabled={savingTemplate || !saveAsTemplate.name.trim()}>
                {savingTemplate ? 'Salvando…' : 'Salvar como modelo novo'}
              </button>
              <button type="button" className="btn btn-outline btn-block" onClick={() => setSaveAsTemplate(null)} disabled={savingTemplate}>
                Não, só neste {isReceipt ? 'recibo' : 'contrato'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editorSource && (
        <div className="contract-editor-overlay">
          <Suspense fallback={<p className="admin-muted">Abrindo o editor…</p>}>
            <ContractTemplateEditor
              contract={{
                buffer: editorSource.buffer,
                title: editorSource.template.name,
                data: buildContractTemplateData(contractData),
                onUse: (buffer) => {
                  const template = editorSource.template
                  setEditedDocx({ templateId: template.id, buffer })
                  setEditorSource(null)
                  setNotice('Texto editado: vale só para este contrato.')
                  if (isAdmin) setSaveAsTemplate({ source: 'docx', name: `${template.name} (editado)`, buffer })
                },
                onCancel: () => setEditorSource(null),
              }}
            />
          </Suspense>
        </div>
      )}

      {signing && (
        <SignatureDialog
          kind="venda"
          contractId={signing.id}
          defaultTitle={savedContractTitle(signing)}
          party={{ name: signing.buyer.name, email: signing.buyer.email }}
          buildFile={() => buildSavedContractFile(signing, logo)}
          onClose={() => setSigning(null)}
          onSent={(request) => {
            updateSignature(request)
            setSigning(null)
          }}
        />
      )}
    </div>
  )
}
