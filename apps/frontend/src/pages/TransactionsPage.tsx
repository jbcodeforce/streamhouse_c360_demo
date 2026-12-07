import { Add, View } from '@carbon/icons-react'
import { Button, InlineLoading, InlineNotification, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@carbon/react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { listTransactions } from '../api/transactions'
import { listAccounts } from '../api/accounts'
import { listCards } from '../api/cards'
import { listCustomers } from '../api/customers'
import { maskCardNumber } from '../lib/format'
import type { Transaction } from '../types/transaction'

const HEADERS = ['Transacted', 'Type', 'Amount', 'Account #', 'Card', 'Customer', 'Merchant', 'Category', 'Status', 'Actions']

export default function TransactionsPage() {
  const navigate = useNavigate()
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [accountNumbers, setAccountNumbers] = useState<Record<string, string>>({})
  const [customerNames, setCustomerNames] = useState<Record<string, string>>({})
  const [cardNumbers, setCardNumbers] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      try {
        const [txns, accts, custs, cards] = await Promise.all([
          listTransactions(), listAccounts(), listCustomers(), listCards(),
        ])
        setTransactions(txns)
        setCardNumbers(Object.fromEntries(cards.map((c) => [c.card_id, maskCardNumber(c.card_number)])))
        setAccountNumbers(Object.fromEntries(accts.map((a) => [a.account_id, a.account_number])))
        setCustomerNames(
          Object.fromEntries(custs.map((c) => [c.customer_id, `${c.first_name} ${c.last_name}`])),
        )
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Failed to load transactions')
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [])

  return (
    <div>
      <div className="page-header">
        <h1>Transactions</h1>
        <Button renderIcon={Add} onClick={() => navigate('/transactions/new')}>Add transaction</Button>
      </div>

      {loading && <InlineLoading description="Loading…" />}
      {error && <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />}

      {!loading && !error && (
        <Table>
          <TableHead>
            <TableRow>
              {HEADERS.map((h) => <TableHeader key={h}>{h}</TableHeader>)}
            </TableRow>
          </TableHead>
          <TableBody>
            {transactions.map((t) => (
              <TableRow key={t.transaction_id}>
                <TableCell>{t.transacted_at ? String(t.transacted_at).slice(0, 10) : '—'}</TableCell>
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
            {transactions.length === 0 && (
              <TableRow><TableCell colSpan={HEADERS.length}>No transactions yet.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
