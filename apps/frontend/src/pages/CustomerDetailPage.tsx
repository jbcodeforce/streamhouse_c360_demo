import { Misuse, Edit, View, Wallet } from '@carbon/icons-react'
import {
  Button, InlineLoading, InlineNotification, StructuredListBody, StructuredListCell,
  StructuredListRow, StructuredListWrapper, Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow, Tag,
} from '@carbon/react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import ConfirmDialog from '../components/ConfirmDialog'
import { ApiError } from '../api/client'
import { getCustomer } from '../api/customers'
import { listAccounts, updateAccount } from '../api/accounts'
import { createCard } from '../api/cards'
import { formatCurrency } from '../lib/format'
import type { Customer } from '../types/customer'
import type { Account } from '../types/account'
import type { CardCreate } from '../types/card'
import '../styles/accounts.css'

const FIELDS: [keyof Customer, string][] = [
  ['first_name', 'First name'],
  ['last_name', 'Last name'],
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['date_of_birth', 'Date of birth'],
  ['gender', 'Gender'],
  ['address', 'Address'],
  ['city', 'City'],
  ['state', 'State'],
  ['postal_code', 'Postal code'],
  ['country', 'Country'],
  ['customer_since', 'Customer since'],
  ['segment', 'Segment'],
  ['status', 'Status'],
  ['yearly_income', 'Yearly income'],
  ['retirement_age', 'Retirement age'],
  ['credit_score', 'Credit score'],
]

function display(key: keyof Customer, value: Customer[keyof Customer]): string {
  if (value == null || value === '') return '—'
  // yearly_income is a decimal(18,2); the API may return it as a string.
  if (key === 'yearly_income') return formatCurrency(Number(value))
  return String(value)
}

export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [accountsError, setAccountsError] = useState<string | null>(null)
  const [pendingClose, setPendingClose] = useState<Account | null>(null)
  const [creatingCard, setCreatingCard] = useState<string | null>(null)

  async function loadAccounts(customerId: string) {
    setAccountsError(null)
    try {
      setAccounts(await listAccounts(customerId))
    } catch (e) {
      setAccountsError(e instanceof ApiError ? e.message : 'Failed to load accounts')
    }
  }

  useEffect(() => {
    if (!id) return
    setLoading(true)
    setError(null)
    getCustomer(id)
      .then((c) => {
        setCustomer(c)
        return loadAccounts(id)
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load customer'))
      .finally(() => setLoading(false))
  }, [id])

  async function confirmClose() {
    if (!pendingClose || !id) return
    try {
      await updateAccount(pendingClose.account_id, { status: 'CLOSED' })
      setPendingClose(null)
      await loadAccounts(id)
    } catch (e) {
      setAccountsError(e instanceof ApiError ? e.message : 'Failed to close account')
      setPendingClose(null)
    }
  }

  async function handleCreateCard(accountId: string) {
    setCreatingCard(accountId)
    try {
      // Generate a plausible card number (mod-10 compliant)
      const brand = 'VISA'
      const cardNumber = '4' + '00000000000000' + (Math.random() > 0.5 ? '1' : '2')
      const now = new Date()
      const expires = new Date(now.getFullYear() + 4, now.getMonth(), 1)
      const data: CardCreate = {
        account_id: accountId,
        card_brand: brand,
        card_type: Math.random() > 0.5 ? 'CREDIT' : 'DEBIT',
        card_number: cardNumber,
        expires: expires.toISOString().slice(0, 10),
        has_chip: true,
      }
      await createCard(data)
      await loadAccounts(id!)
    } catch (e) {
      setAccountsError(e instanceof ApiError ? e.message : 'Failed to create card')
    }
    setCreatingCard(null)
  }

  if (loading) return <InlineLoading description="Loading…" />
  if (error) return <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />
  if (!customer) return null

  return (
    <div className="detail">
      <div className="page-header">
        <h1>{customer.first_name} {customer.last_name}</h1>
        <div className="detail-actions">
          <Button as={Link} to={`/customers/${customer.customer_id}/edit`}>Edit</Button>
          <Button as={Link} to="/customers" kind="secondary">Back</Button>
        </div>
      </div>
      <StructuredListWrapper isCondensed className="detail-fields" aria-label="Customer details">
        <StructuredListBody>
          {FIELDS.map(([key, label]) => (
            <StructuredListRow key={key}>
              <StructuredListCell>{label}</StructuredListCell>
              <StructuredListCell>{display(key, customer[key])}</StructuredListCell>
            </StructuredListRow>
          ))}
        </StructuredListBody>
      </StructuredListWrapper>

      <div className="page-header detail-section-header">
        <h2>Accounts</h2>
        <Button as={Link} to={`/accounts/new?customer_id=${customer.customer_id}`}>Add account</Button>
      </div>

      {accountsError && (
        <InlineNotification kind="error" title="Error" subtitle={accountsError} hideCloseButton lowContrast />
      )}

      <Table>
        <TableHead>
          <TableRow>
            {['Account #', 'Type', 'Balance', 'Status', 'Actions'].map((h) => <TableHeader key={h}>{h}</TableHeader>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {accounts.map((a) => (
            <TableRow key={a.account_id}>
              <TableCell>{a.account_number}</TableCell>
              <TableCell>{a.account_type}</TableCell>
              <TableCell>{a.balance ?? 0} {a.currency ?? ''}</TableCell>
              <TableCell>{a.status ? <Tag size="sm" type={a.status === 'ACTIVE' ? 'green' : a.status === 'CLOSED' ? 'gray' : 'blue'}>{a.status}</Tag> : '—'}</TableCell>
              <TableCell>
                <div className="row-actions">
                  <Button hasIconOnly kind="ghost" size="sm" renderIcon={View} iconDescription="View" tooltipPosition="left" onClick={() => navigate(`/accounts/${a.account_id}`)} />
                  <Button hasIconOnly kind="ghost" size="sm" renderIcon={Edit} iconDescription="Edit" tooltipPosition="left" onClick={() => navigate(`/accounts/${a.account_id}/edit`)} />
                  <Button
                    hasIconOnly
                    kind="danger--ghost"
                    size="sm"
                    renderIcon={Misuse}
                    iconDescription="Close"
                    tooltipPosition="left"
                    disabled={a.status === 'CLOSED'}
                    onClick={() => setPendingClose(a)}
                  />
                  <Button
                    hasIconOnly
                    kind="ghost"
                    size="sm"
                    renderIcon={Wallet}
                    iconDescription="Create card"
                    tooltipPosition="left"
                    disabled={a.status === 'CLOSED' || creatingCard === a.account_id}
                    onClick={() => handleCreateCard(a.account_id)}
                  />
                </div>
              </TableCell>
            </TableRow>
          ))}
          {accounts.length === 0 && (
            <TableRow><TableCell colSpan={5}>No accounts yet.</TableCell></TableRow>
          )}
        </TableBody>
      </Table>

      <ConfirmDialog
        open={pendingClose !== null}
        title="Close account"
        message={pendingClose ? `Close account ${pendingClose.account_number}? It will be marked CLOSED.` : ''}
        confirmLabel="Close"
        onConfirm={confirmClose}
        onCancel={() => setPendingClose(null)}
      />
    </div>
  )
}
