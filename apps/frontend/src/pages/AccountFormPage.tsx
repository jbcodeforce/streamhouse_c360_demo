import {
  Button, ButtonSet, Form, InlineLoading, InlineNotification, Select, SelectItem, Stack, TextInput,
} from '@carbon/react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { createAccount, getAccount, updateAccount } from '../api/accounts'
import { listCustomers } from '../api/customers'
import type { AccountCreate } from '../types/account'
import type { Customer } from '../types/customer'

type FormState = Record<keyof AccountCreate, string>

const EMPTY: FormState = {
  customer_id: '', account_number: '', account_type: 'CHECKING', currency: 'USD',
  balance: '', credit_limit: '', opened_date: '', closed_date: '', status: 'ACTIVE',
}

const ACCOUNT_TYPES = ['CHECKING', 'SAVINGS', 'CREDIT', 'LOAN']
const STATUSES = ['ACTIVE', 'CLOSED', 'FROZEN']
const DATE_FIELDS = new Set<keyof AccountCreate>(['opened_date', 'closed_date'])

function toPayload(form: FormState): AccountCreate {
  const out = {} as Record<string, string | number>
  for (const key of Object.keys(form) as (keyof FormState)[]) {
    const value = form[key].trim()
    if (value === '') continue
    if (key === 'balance' || key === 'credit_limit') {
      out[key] = Number(value)
    } else {
      out[key] = value
    }
  }
  return out as unknown as AccountCreate
}

export default function AccountFormPage() {
  const { customerId, accountId } = useParams<{ customerId?: string; accountId?: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const isEdit = Boolean(accountId)
  const presetCustomerId = customerId ?? searchParams.get('customer_id') ?? ''

  const [form, setForm] = useState<FormState>(
    presetCustomerId ? { ...EMPTY, customer_id: presetCustomerId } : EMPTY,
  )
  const [customers, setCustomers] = useState<Customer[]>([])
  const [errors, setErrors] = useState<Partial<Record<keyof AccountCreate, string>>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function init() {
      try {
        const [custs, account] = await Promise.all([
          listCustomers(),
          accountId ? getAccount(accountId) : Promise.resolve(null),
        ])
        setCustomers(custs)
        if (account) {
          const next = { ...EMPTY }
          for (const key of Object.keys(EMPTY) as (keyof FormState)[]) {
            const v = account[key]
            if (v == null) {
              next[key] = ''
            } else {
              const s = String(v)
              next[key] = DATE_FIELDS.has(key) ? s.slice(0, 10) : s
            }
          }
          setForm(next)
        }
      } catch (e) {
        setSubmitError(e instanceof ApiError ? e.message : 'Failed to load form')
      } finally {
        setLoading(false)
      }
    }
    void init()
  }, [accountId])

  function validate(): boolean {
    const next: Partial<Record<keyof AccountCreate, string>> = {}
    if (!form.customer_id.trim()) next.customer_id = 'Customer is required'
    if (!form.account_number.trim()) next.account_number = 'Account number is required'
    if (!form.account_type.trim()) next.account_type = 'Account type is required'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitError(null)
    if (!validate()) return
    const payload = toPayload(form)
    try {
      if (isEdit && accountId) {
        await updateAccount(accountId, payload)
      } else {
        await createAccount(payload)
      }
      navigate(returnTo)
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Failed to save account')
    }
  }

  function set<K extends keyof FormState>(key: K, value: string) {
    setForm({ ...form, [key]: value })
  }

  const customerLocked = Boolean(presetCustomerId) || Boolean(isEdit && accountId)
  const returnTo = form.customer_id ? `/customers/${form.customer_id}` : '/customers'

  const pageTitle = isEdit ? 'Edit account' : 'New account'
  if (loading) return <InlineLoading description="Loading…" />

  return (
    <div>
      <div className="page-header">
        <h1>{pageTitle}</h1>
      </div>
      <Form className="form" onSubmit={onSubmit} noValidate>
        <Stack gap={5}>
          <Select
            id="customer_id"
            labelText="Customer"
            value={form.customer_id}
            disabled={customerLocked}
            invalid={Boolean(errors.customer_id)}
            invalidText={errors.customer_id}
            onChange={(e) => set('customer_id', e.target.value)}
          >
            <SelectItem value="" text="Select a customer…" />
            {customers.map((c) => (
              <SelectItem
                key={c.customer_id}
                value={c.customer_id}
                text={`${c.first_name} ${c.last_name} — ${c.email}`}
              />
            ))}
          </Select>

          <TextInput
            id="account_number"
            labelText="Account number"
            value={form.account_number}
            invalid={Boolean(errors.account_number)}
            invalidText={errors.account_number}
            onChange={(e) => set('account_number', e.target.value)}
          />

          <Select
            id="account_type"
            labelText="Account type"
            value={form.account_type}
            invalid={Boolean(errors.account_type)}
            invalidText={errors.account_type}
            onChange={(e) => set('account_type', e.target.value)}
          >
            {ACCOUNT_TYPES.map((t) => <SelectItem key={t} value={t} text={t} />)}
          </Select>

          <TextInput id="currency" labelText="Currency" value={form.currency} onChange={(e) => set('currency', e.target.value)} />
          <TextInput id="balance" labelText="Balance" type="number" step="0.01" value={form.balance} onChange={(e) => set('balance', e.target.value)} />
          <TextInput id="credit_limit" labelText="Credit limit" type="number" step="0.01" value={form.credit_limit} onChange={(e) => set('credit_limit', e.target.value)} />
          <TextInput id="opened_date" labelText="Opened date" type="date" value={form.opened_date} onChange={(e) => set('opened_date', e.target.value)} />
          <TextInput id="closed_date" labelText="Closed date" type="date" value={form.closed_date} onChange={(e) => set('closed_date', e.target.value)} />

          <Select id="status" labelText="Status" value={form.status} onChange={(e) => set('status', e.target.value)}>
            {STATUSES.map((s) => <SelectItem key={s} value={s} text={s} />)}
          </Select>

          {submitError && (
            <InlineNotification kind="error" title="Error" subtitle={submitError} hideCloseButton lowContrast />
          )}
          <ButtonSet>
            <Button type="button" kind="secondary" onClick={() => navigate(returnTo)}>Cancel</Button>
            <Button type="submit">Save</Button>
          </ButtonSet>
        </Stack>
      </Form>
    </div>
  )
}
