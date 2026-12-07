import { Button, ButtonSet, Form, InlineLoading, InlineNotification, Stack, TextInput } from '@carbon/react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { createCustomer, getCustomer, updateCustomer } from '../api/customers'
import type { CustomerCreate } from '../types/customer'

type FormState = Record<keyof CustomerCreate, string>

const EMPTY: FormState = {
  first_name: '', last_name: '', email: '', phone: '', date_of_birth: '', gender: '',
  address: '', city: '', state: '', postal_code: '',
  country: 'US', customer_since: '', segment: '', status: 'ACTIVE',
  yearly_income: '', retirement_age: '', credit_score: '',
}

const TEXT_FIELDS: [keyof CustomerCreate, string, string?][] = [
  ['first_name', 'First name'],
  ['last_name', 'Last name'],
  ['email', 'Email', 'email'],
  ['phone', 'Phone'],
  ['date_of_birth', 'Date of birth', 'date'],
  ['gender', 'Gender'],
  ['address', 'Address'],
  ['city', 'City'],
  ['state', 'State'],
  ['postal_code', 'Postal code'],
  ['country', 'Country'],
  ['customer_since', 'Customer since', 'date'],
  ['segment', 'Segment'],
  ['status', 'Status'],
  ['yearly_income', 'Yearly income', 'number'],
  ['retirement_age', 'Retirement age', 'number'],
  ['credit_score', 'Credit score', 'number'],
]

// Numeric fields are sent as JSON numbers (the backend validates their ranges).
const NUMBER_FIELDS = new Set<keyof CustomerCreate>(['yearly_income', 'retirement_age', 'credit_score'])

// Fields rendered as <input type="date">, which only accepts yyyy-MM-dd.
// The backend may serialize these as full datetimes (e.g. date_of_birth),
// so loaded values are trimmed to the date portion.
const DATE_FIELDS = new Set<keyof CustomerCreate>(
  TEXT_FIELDS.filter(([, , type]) => type === 'date').map(([key]) => key),
)

function toPayload(form: FormState): CustomerCreate {
  const out = {} as Record<string, string | number>
  for (const key of Object.keys(form) as (keyof FormState)[]) {
    const value = form[key].trim()
    // Omit empty fields rather than sending null: the backend's non-optional
    // defaulted fields (country, customer_since, status) reject an explicit
    // null (422) and apply their default only when the key is absent.
    if (value !== '') {
      out[key] = NUMBER_FIELDS.has(key) ? Number(value) : value
    }
  }
  // Required fields are guaranteed present by validation before this runs.
  return out as unknown as CustomerCreate
}

export default function CustomerFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const isEdit = Boolean(id)

  const [form, setForm] = useState<FormState>(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<keyof CustomerCreate, string>>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [loading, setLoading] = useState(isEdit)

  useEffect(() => {
    if (!id) return
    getCustomer(id)
      .then((c) => {
        const next = { ...EMPTY }
        for (const key of Object.keys(EMPTY) as (keyof FormState)[]) {
          const v = c[key]
          if (v == null) {
            next[key] = ''
          } else {
            const s = String(v)
            next[key] = DATE_FIELDS.has(key) ? s.slice(0, 10) : s
          }
        }
        setForm(next)
      })
      .catch((e) => setSubmitError(e instanceof ApiError ? e.message : 'Failed to load customer'))
      .finally(() => setLoading(false))
  }, [id])

  function validate(): boolean {
    const next: Partial<Record<keyof CustomerCreate, string>> = {}
    if (!form.first_name.trim()) next.first_name = 'First name is required'
    if (!form.last_name.trim()) next.last_name = 'Last name is required'
    if (!form.email.trim()) next.email = 'Email is required'

    const income = form.yearly_income.trim()
    if (income !== '' && !(Number(income) >= 0)) next.yearly_income = 'Yearly income must be 0 or more'
    const retirement = form.retirement_age.trim()
    if (retirement !== '' && !(Number.isInteger(Number(retirement)) && Number(retirement) >= 0 && Number(retirement) <= 120)) {
      next.retirement_age = 'Retirement age must be a whole number between 0 and 120'
    }
    const score = form.credit_score.trim()
    if (score !== '' && !(Number.isInteger(Number(score)) && Number(score) >= 300 && Number(score) <= 850)) {
      next.credit_score = 'Credit score must be a whole number between 300 and 850'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitError(null)
    if (!validate()) return
    const payload = toPayload(form)
    try {
      if (isEdit && id) {
        await updateCustomer(id, payload)
      } else {
        await createCustomer(payload)
      }
      navigate('/customers')
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Failed to save customer')
    }
  }

  if (loading) return <InlineLoading description="Loading…" />

  return (
    <div>
      <div className="page-header">
        <h1>{isEdit ? 'Edit customer' : 'New customer'}</h1>
      </div>
      <Form className="form" onSubmit={onSubmit} noValidate>
        <Stack gap={5}>
          {TEXT_FIELDS.map(([key, label, type]) => (
            <TextInput
              key={key}
              id={key}
              labelText={label}
              type={type ?? 'text'}
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              invalid={Boolean(errors[key])}
              invalidText={errors[key]}
            />
          ))}
          {submitError && (
            <InlineNotification kind="error" title="Error" subtitle={submitError} hideCloseButton lowContrast />
          )}
          <ButtonSet>
            {isEdit && (
              <Button type="button" kind="tertiary" onClick={() => navigate(`/customers/${id}/account`)}>
                Add account
              </Button>
            )}
            <Button type="button" kind="secondary" onClick={() => navigate('/customers')}>Cancel</Button>
            <Button type="submit">Save</Button>
          </ButtonSet>
        </Stack>
      </Form>
    </div>
  )
}
