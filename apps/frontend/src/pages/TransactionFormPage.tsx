import { Button, ButtonSet, Form, InlineLoading, InlineNotification, Select, SelectItem, Stack, TextInput } from '@carbon/react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { createTransaction } from '../api/transactions'
import { listAccounts } from '../api/accounts'
import { listCards } from '../api/cards'
import { maskCardNumber } from '../lib/format'
import type { Account } from '../types/account'
import type { Card } from '../types/card'
import type { TransactionCreate } from '../types/transaction'

const TYPES = ['CREDIT', 'DEBIT', 'TRANSFER', 'FEE', 'INTEREST']
const CHANNELS = ['ONLINE', 'ATM', 'POS', 'MOBILE', 'BRANCH']
const STATUSES = ['COMPLETED', 'PENDING', 'FAILED']
const CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'CAD',
  'AUD',
  'CHF',
  'CNY',
  'HKD',
  'NZD',
  'SGD',
  'SEK',
]

export default function TransactionFormPage() {
  const navigate = useNavigate()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [accountId, setAccountId] = useState('')
  const [cardId, setCardId] = useState('')
  const [transactionType, setTransactionType] = useState('CREDIT')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('USD')
  const [channel, setChannel] = useState('ONLINE')
  const [description, setDescription] = useState('')
  const [merchantName, setMerchantName] = useState('')
  const [merchantCategory, setMerchantCategory] = useState('')
  const [merchantCity, setMerchantCity] = useState('')
  const [merchantState, setMerchantState] = useState('')
  const [status, setStatus] = useState('COMPLETED')
  const [errors, setErrors] = useState<{ accountId?: string; amount?: string }>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    listAccounts()
      .then(setAccounts)
      .catch((e) => setSubmitError(e instanceof ApiError ? e.message : 'Failed to load accounts'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!accountId) return
    listCards(accountId)
      .then((crds) => {
        setCards(crds)
        setCardId((prev) => (crds.some((c) => c.card_id === prev) ? prev : ''))
      })
      .catch((e) => setSubmitError(e instanceof ApiError ? e.message : 'Failed to load cards'))
  }, [accountId])

  function handleAccountChange(id: string) {
    setAccountId(id)
    setCardId('')
    if (!id) {
      setCards([])
      return
    }
    const acct = accounts.find((a) => a.account_id === id)
    if (acct?.currency) {
      setCurrency(acct.currency)
    }
  }

  function validate(): boolean {
    const next: typeof errors = {}
    if (!accountId) next.accountId = 'An account is required'
    if (amount.trim() === '' || Number.isNaN(Number(amount))) next.amount = 'A valid amount is required'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitError(null)
    if (!validate()) return
    const account = accounts.find((a) => a.account_id === accountId)
    if (!account) {
      setErrors({ accountId: 'An account is required' })
      return
    }
    const payload: TransactionCreate = {
      account_id: accountId,
      customer_id: account.customer_id,
      transaction_type: transactionType,
      amount: Number(amount),
      currency: currency.trim() || 'USD',
      channel,
      status,
    }
    if (cardId) payload.card_id = cardId
    if (description.trim()) payload.description = description.trim()
    if (merchantName.trim()) payload.merchant_name = merchantName.trim()
    if (merchantCategory.trim()) payload.merchant_category = merchantCategory.trim()
    if (merchantCity.trim()) payload.merchant_city = merchantCity.trim()
    if (merchantState.trim()) payload.merchant_state = merchantState.trim()
    try {
      await createTransaction(payload)
      navigate('/transactions')
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Failed to save transaction')
    }
  }

  if (loading) return <InlineLoading description="Loading…" />

  return (
    <div>
      <div className="page-header">
        <h1>New transaction</h1>
      </div>
      <Form className="form" onSubmit={onSubmit} noValidate>
        <Stack gap={5}>
          <Select id="account_id" labelText="Account" value={accountId} onChange={(e) => handleAccountChange(e.target.value)} invalid={Boolean(errors.accountId)} invalidText={errors.accountId}>
            <SelectItem value="" text="Select an account…" />
            {accounts.map((a) => (
              <SelectItem key={a.account_id} value={a.account_id} text={`${a.account_number} (${a.account_type})`} />
            ))}
          </Select>
          <Select id="card_id" labelText="Card" value={cardId} onChange={(e) => setCardId(e.target.value)} disabled={!accountId}>
            <SelectItem value="" text="No card" />
            {cards.map((c) => (
              <SelectItem key={c.card_id} value={c.card_id} text={`${maskCardNumber(c.card_number)} (${c.card_brand} ${c.card_type})`} />
            ))}
          </Select>
          <Select id="transaction_type" labelText="Type" value={transactionType} onChange={(e) => setTransactionType(e.target.value)}>
            {TYPES.map((v) => <SelectItem key={v} value={v} text={v} />)}
          </Select>
          <TextInput id="amount" labelText="Amount" type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} invalid={Boolean(errors.amount)} invalidText={errors.amount} />
          <Select id="currency" labelText="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((v) => <SelectItem key={v} value={v} text={v} />)}
          </Select>
          <Select id="channel" labelText="Channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
            {CHANNELS.map((v) => <SelectItem key={v} value={v} text={v} />)}
          </Select>
          <TextInput id="description" labelText="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
          <TextInput id="merchant_name" labelText="Merchant" value={merchantName} onChange={(e) => setMerchantName(e.target.value)} />
          <TextInput id="merchant_category" labelText="Merchant category" value={merchantCategory} onChange={(e) => setMerchantCategory(e.target.value)} />
          <TextInput id="merchant_city" labelText="Merchant city" value={merchantCity} onChange={(e) => setMerchantCity(e.target.value)} />
          <TextInput id="merchant_state" labelText="Merchant state" value={merchantState} onChange={(e) => setMerchantState(e.target.value)} />
          <Select id="status" labelText="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((v) => <SelectItem key={v} value={v} text={v} />)}
          </Select>
          {submitError && (
            <InlineNotification kind="error" title="Error" subtitle={submitError} hideCloseButton lowContrast />
          )}
          <ButtonSet>
            <Button type="button" kind="secondary" onClick={() => navigate('/transactions')}>Cancel</Button>
            <Button type="submit">Save</Button>
          </ButtonSet>
        </Stack>
      </Form>
    </div>
  )
}
