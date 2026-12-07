import { AddAlt } from '@carbon/icons-react'
import {
  Button, Form, InlineLoading, InlineNotification, Select, SelectItem, StructuredListBody,
  StructuredListCell, StructuredListRow, StructuredListWrapper, Table, TableBody, TableCell,
  TableHead, TableHeader, TableRow, TextInput,
} from '@carbon/react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { getAccount } from '../api/accounts'
import { createCard, listCards, updateCard } from '../api/cards'
import type { Account } from '../types/account'
import { maskCardNumber } from '../lib/format'
import type { Card, CardCreate, CardUpdate } from '../types/card'
import '../styles/accounts.css'

const FIELDS: [keyof Account, string][] = [
  ['account_number', 'Account number'],
  ['account_type', 'Account type'],
  ['customer_id', 'Customer ID'],
  ['currency', 'Currency'],
  ['balance', 'Balance'],
  ['credit_limit', 'Credit limit'],
  ['opened_date', 'Opened date'],
  ['closed_date', 'Closed date'],
  ['status', 'Status'],
]

const CARD_BRANDS = ['VISA', 'MASTERCARD', 'AMEX', 'DISCOVER', 'OTHER']
const CARD_TYPES = ['DEBIT', 'CREDIT']

interface NewCardForm {
  card_brand: string
  card_type: string
  card_number: string
  expires: string
  has_chip: boolean
  credit_limit: string
}

// Default expiry: four years out, as an ISO date (the API expects a full date).
function emptyNewCard(): NewCardForm {
  const now = new Date()
  return {
    card_brand: 'VISA',
    card_type: 'DEBIT',
    card_number: '',
    expires: new Date(now.getFullYear() + 4, now.getMonth(), 1).toISOString().slice(0, 10),
    has_chip: true,
    credit_limit: '',
  }
}

export default function AccountDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [account, setAccount] = useState<Account | null>(null)
  const [cards, setCards] = useState<Card[]>([])
  const [cardsError, setCardsError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editingCardId, setEditingCardId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<CardUpdate>({})
  const [editError, setEditError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [showNewCard, setShowNewCard] = useState(false)
  const [newCard, setNewCard] = useState<NewCardForm>(emptyNewCard)
  const [newCardError, setNewCardError] = useState<string | null>(null)
  const [creatingCard, setCreatingCard] = useState(false)

  useEffect(() => {
    if (!id) return
    setLoading(true)
    setError(null)
    getAccount(id)
      .then(setAccount)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load account'))
      .finally(() => setLoading(false))
    setCardsError(null)
    listCards(id)
      .then(setCards)
      .catch((e) => setCardsError(e instanceof ApiError ? e.message : 'Failed to load cards'))
  }, [id])

  if (loading) return <InlineLoading description="Loading…" />
  if (error) return <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />
  if (!account) return null

  async function saveCard(cardId: string) {
    setEditError(null)
    if (Object.keys(editForm).length === 0) {
      setEditingCardId(null)
      return
    }
    try {
      await updateCard(cardId, editForm)
      const refreshed = await listCards(id!)
      setCards(refreshed)
      setEditingCardId(null)
      setEditForm({})
      setSuccessMsg('Card updated successfully.')
      setTimeout(() => setSuccessMsg(null), 3000)
    } catch (e) {
      setEditError(e instanceof ApiError ? e.message : 'Failed to update card')
    }
  }

  function openNewCard() {
    setNewCard(emptyNewCard())
    setNewCardError(null)
    setShowNewCard(true)
  }

  function closeNewCard() {
    setShowNewCard(false)
    setNewCardError(null)
  }

  function setNewCardField<K extends keyof NewCardForm>(key: K, value: NewCardForm[K]) {
    setNewCard((prev) => ({ ...prev, [key]: value }))
  }

  async function submitNewCard(e: React.FormEvent) {
    e.preventDefault()
    setNewCardError(null)
    const number = newCard.card_number.replace(/\s+/g, '')
    if (!/^\d{12,19}$/.test(number)) {
      setNewCardError('Card number must be 12 to 19 digits.')
      return
    }
    const data: CardCreate = {
      account_id: id!,
      card_brand: newCard.card_brand,
      card_type: newCard.card_type,
      card_number: number,
      expires: newCard.expires,
      has_chip: newCard.has_chip,
      credit_limit:
        newCard.card_type === 'CREDIT' && newCard.credit_limit !== '' ? newCard.credit_limit : null,
    }
    setCreatingCard(true)
    try {
      await createCard(data)
      setCards(await listCards(id!))
      setShowNewCard(false)
      setSuccessMsg('Card created successfully.')
      setTimeout(() => setSuccessMsg(null), 3000)
    } catch (err) {
      setNewCardError(err instanceof ApiError ? err.message : 'Failed to create card')
    } finally {
      setCreatingCard(false)
    }
  }

  function cancelEdit() {
    setEditingCardId(null)
    setEditForm({})
    setEditError(null)
  }

  function setEditField<K extends keyof CardUpdate>(key: K, value: CardUpdate[K]) {
    setEditForm((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <div className="detail">
      <div className="page-header">
        <h1>Account {account.account_number}</h1>
        <div className="detail-actions">
          <Button as={Link} to={`/accounts/${account.account_id}/edit`}>Edit</Button>
          <Button as={Link} to={`/customers/${account.customer_id}`} kind="secondary">Back</Button>
        </div>
      </div>
      <StructuredListWrapper isCondensed className="detail-fields" aria-label="Account details">
        <StructuredListBody>
          {FIELDS.map(([key, label]) => (
            <StructuredListRow key={key}>
              <StructuredListCell>{label}</StructuredListCell>
              <StructuredListCell>{(account[key] as string | number | null) ?? '—'}</StructuredListCell>
            </StructuredListRow>
          ))}
        </StructuredListBody>
      </StructuredListWrapper>

      <div className="page-header detail-section-header">
        <h2>Cards</h2>
        <Button
          hasIconOnly
          kind="ghost"
          renderIcon={AddAlt}
          iconDescription="Add card"
          tooltipPosition="left"
          onClick={showNewCard ? closeNewCard : openNewCard}
        />
      </div>

      {showNewCard && (
        <Form className="card-form" aria-label="New card" onSubmit={submitNewCard}>
          <Select id="new-card-brand" labelText="Brand" size="sm" value={newCard.card_brand} onChange={(e) => setNewCardField('card_brand', e.target.value)}>
            {CARD_BRANDS.map((b) => <SelectItem key={b} value={b} text={b} />)}
          </Select>
          <Select id="new-card-type" labelText="Type" size="sm" value={newCard.card_type} onChange={(e) => setNewCardField('card_type', e.target.value)}>
            {CARD_TYPES.map((t) => <SelectItem key={t} value={t} text={t} />)}
          </Select>
          <TextInput
            id="new-card-number"
            labelText="Card number"
            size="sm"
            inputMode="numeric"
            required
            value={newCard.card_number}
            onChange={(e) => setNewCardField('card_number', e.target.value)}
          />
          <TextInput id="new-card-expires" labelText="Expires" size="sm" type="date" required value={newCard.expires} onChange={(e) => setNewCardField('expires', e.target.value)} />
          <Select id="new-card-chip" labelText="Chip" size="sm" value={newCard.has_chip ? 'true' : 'false'} onChange={(e) => setNewCardField('has_chip', e.target.value === 'true')}>
            <SelectItem value="true" text="Yes" />
            <SelectItem value="false" text="No" />
          </Select>
          {newCard.card_type === 'CREDIT' && (
            <TextInput id="new-card-limit" labelText="Credit limit" size="sm" type="number" step="0.01" min="0" value={newCard.credit_limit} onChange={(e) => setNewCardField('credit_limit', e.target.value)} />
          )}
          <div className="card-form__actions">
            <Button type="submit" size="sm" disabled={creatingCard}>
              {creatingCard ? 'Creating…' : 'Create card'}
            </Button>
            <Button type="button" size="sm" kind="secondary" onClick={closeNewCard}>Cancel</Button>
          </div>
          {newCardError && (
            <div className="card-form__actions">
              <InlineNotification kind="error" title="Error" subtitle={newCardError} hideCloseButton lowContrast />
            </div>
          )}
        </Form>
      )}

      {cardsError && <InlineNotification kind="error" title="Error" subtitle={cardsError} hideCloseButton lowContrast />}

      <Table>
        <TableHead>
          <TableRow>
            {['Card #', 'Brand', 'Type', 'Expires', 'Chip', 'Credit limit', 'Actions'].map((h) => <TableHeader key={h}>{h}</TableHeader>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {cards.map((c) => {
            const isEditing = editingCardId === c.card_id
            return (
              <TableRow key={c.card_id} className={isEditing ? 'card-edit-row' : undefined}>
                <TableCell>{isEditing ? c.card_number : maskCardNumber(c.card_number)}</TableCell>
                {isEditing ? (
                  <TableCell colSpan={6}>
                    <div className="card-edit-row__fields">
                      <Select id={`edit-brand-${c.card_id}`} labelText="Brand" size="sm" value={editForm.card_brand ?? c.card_brand} onChange={(e) => setEditField('card_brand', e.target.value)}>
                        {CARD_BRANDS.map((b) => <SelectItem key={b} value={b} text={b} />)}
                      </Select>
                      <Select id={`edit-type-${c.card_id}`} labelText="Type" size="sm" value={editForm.card_type ?? c.card_type} onChange={(e) => setEditField('card_type', e.target.value)}>
                        {CARD_TYPES.map((t) => <SelectItem key={t} value={t} text={t} />)}
                      </Select>
                      <TextInput id={`edit-expires-${c.card_id}`} labelText="Expires" size="sm" type="month" value={editForm.expires ?? c.expires} onChange={(e) => setEditField('expires', e.target.value)} />
                      <Select
                        id={`edit-chip-${c.card_id}`}
                        labelText="Chip"
                        size="sm"
                        value={editForm.has_chip != null ? (editForm.has_chip ? 'true' : 'false') : (c.has_chip ? 'true' : 'false')}
                        onChange={(e) => setEditField('has_chip', e.target.value === 'true')}
                      >
                        <SelectItem value="true" text="Yes" />
                        <SelectItem value="false" text="No" />
                      </Select>
                      <TextInput id={`edit-limit-${c.card_id}`} labelText="Credit limit" size="sm" type="number" step="0.01" value={String(editForm.credit_limit ?? (c.credit_limit != null ? String(c.credit_limit) : ''))} onChange={(e) => setEditField('credit_limit', e.target.value)} />
                    </div>
                    <div className="card-edit-row__actions">
                      <Button size="sm" onClick={() => saveCard(c.card_id)}>Save</Button>
                      <Button size="sm" kind="secondary" onClick={cancelEdit}>Cancel</Button>
                    </div>
                    {editError && <InlineNotification kind="error" title="Error" subtitle={editError} hideCloseButton lowContrast />}
                  </TableCell>
                ) : (
                  <>
                    <TableCell>{c.card_brand}</TableCell>
                    <TableCell>{c.card_type}</TableCell>
                    <TableCell>{c.expires}</TableCell>
                    <TableCell>{c.has_chip ? 'Yes' : 'No'}</TableCell>
                    <TableCell>{c.credit_limit ?? '—'}</TableCell>
                    <TableCell>
                      <Button size="sm" kind="ghost" onClick={() => {
                        setEditingCardId(c.card_id)
                        setEditForm({
                          card_brand: c.card_brand,
                          card_type: c.card_type,
                          expires: c.expires,
                          has_chip: c.has_chip,
                          credit_limit: c.credit_limit != null ? String(c.credit_limit) : '',
                        })
                        setEditError(null)
                      }}>Edit</Button>
                    </TableCell>
                  </>
                )}
              </TableRow>
            )
          })}
          {cards.length === 0 && !cardsError && (
            <TableRow><TableCell colSpan={7}>No cards yet.</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
      {successMsg && (
        <InlineNotification kind="success" title="Success" subtitle={successMsg} hideCloseButton lowContrast />
      )}
    </div>
  )
}
