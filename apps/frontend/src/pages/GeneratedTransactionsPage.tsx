import { View } from '@carbon/icons-react'
import { Button, InlineNotification, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@carbon/react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { listAccounts } from '../api/accounts'
import { listCards } from '../api/cards'
import { listCustomers } from '../api/customers'
import { maskCardNumber } from '../lib/format'
import type { Transaction } from '../types/transaction'

const HEADERS = ['Transacted', 'Type', 'Amount', 'Account #', 'Card', 'Customer', 'Merchant', 'Category', 'Status', 'Actions']

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

export default function GeneratedTransactionsPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const transactions = (location.state as { transactions?: Transaction[] } | null)?.transactions
  const [accountNumbers, setAccountNumbers] = useState<Record<string, string>>({})
  const [customerNames, setCustomerNames] = useState<Record<string, string>>({})
  const [cardNumbers, setCardNumbers] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!transactions) return
    async function load() {
      try {
        const [accts, custs, cards] = await Promise.all([listAccounts(), listCustomers(), listCards()])
        setCardNumbers(Object.fromEntries(cards.map((c) => [c.card_id, maskCardNumber(c.card_number)])))
        setAccountNumbers(Object.fromEntries(accts.map((a) => [a.account_id, a.account_number])))
        setCustomerNames(
          Object.fromEntries(custs.map((c) => [c.customer_id, `${c.first_name} ${c.last_name}`])),
        )
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Failed to load account and customer names')
      }
    }
    void load()
  }, [transactions])

  if (!transactions) {
    return (
      <div>
        <div className="page-header">
          <h1>Generated transactions</h1>
          <Button as={Link} to="/scenarios" kind="secondary">Back to scenarios</Button>
        </div>
        <InlineNotification kind="info" title="No generated transactions to display." hideCloseButton lowContrast />
      </div>
    )
  }

  const sorted = [...transactions].sort((a, b) =>
    String(b.transacted_at ?? '').localeCompare(String(a.transacted_at ?? '')),
  )

  return (
    <div>
      <div className="page-header">
        <h1>Generated transactions ({transactions.length})</h1>
        <Button as={Link} to="/scenarios" kind="secondary">Back to scenarios</Button>
      </div>

      {error && <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />}

      <Table>
        <TableHead>
          <TableRow>
            {HEADERS.map((h) => <TableHeader key={h}>{h}</TableHeader>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {sorted.map((t) => (
            <TableRow key={t.transaction_id}>
              <TableCell>{formatDateTime(t.transacted_at)}</TableCell>
              <TableCell>{t.transaction_type}</TableCell>
              <TableCell>{t.amount} {t.currency ?? ''}</TableCell>
              <TableCell>{t.account_id ? (accountNumbers[t.account_id] ?? t.account_id) : '—'}</TableCell>
              <TableCell>{t.card_id ? (cardNumbers[t.card_id] ?? t.card_id) : '—'}</TableCell>
              <TableCell>{customerNames[t.customer_id] ?? t.customer_id}</TableCell>
              <TableCell>{t.merchant_name ?? '—'}</TableCell>
              <TableCell>{t.merchant_category ?? '—'}</TableCell>
              <TableCell>{t.status ?? '—'}</TableCell>
              <TableCell>
                <Button hasIconOnly kind="ghost" size="sm" renderIcon={View} iconDescription="View" tooltipPosition="left" onClick={() => navigate(`/transactions/${t.transaction_id}`)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
