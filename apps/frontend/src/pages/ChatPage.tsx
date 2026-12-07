import { useEffect, useRef, useState } from 'react'
import { Bot, NetworkOverlay, Reset, SendAlt } from '@carbon/icons-react'
import { Button, Modal, TextInput } from '@carbon/react'
import { ApiError } from '../api/client'
import { getChatWelcome, resetChatSession, sendChatMessage } from '../api/chat'
import type { ChatMessage } from '../types/chat'
import '../styles/pages.css'

/** A rendered message; `error` marks a failed turn (shown but not sent as history). */
type DisplayMessage = ChatMessage & { error?: boolean }

/** A UUID for a new conversation; falls back when crypto.randomUUID is absent. */
function newSessionId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `sess-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`
}

export default function ChatPage() {
  const [greeting, setGreeting] = useState<string | null>(null)
  const [messages, setMessages] = useState<DisplayMessage[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [archOpen, setArchOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  // Fetch the greeting on mount. This also confirms the frontend reaches the
  // backend (CHAT_FIRST_PROMPT propagation); on failure we degrade gracefully.
  useEffect(() => {
    let active = true
    getChatWelcome()
      .then((w) => { if (active) setGreeting(w.prompt) })
      .catch(() => { if (active) setGreeting('Hi there') })
    return () => { active = false }
  }, [])

  // Keep the newest message in view.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, sending])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const text = input.trim()
    if (!text || sending) return

    // Mint the session id on the first submit; reuse it for the whole conversation.
    let sid = sessionId
    if (!sid) {
      sid = newSessionId()
      setSessionId(sid)
    }

    const history: ChatMessage[] = messages
      .filter((m) => !m.error)
      .map(({ role, content }) => ({ role, content }))

    setMessages((prev) => [...prev, { role: 'user', content: text }])
    setInput('')
    setSending(true)
    try {
      const res = await sendChatMessage(text, history, sid)
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }])
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to reach the assistant.'
      setMessages((prev) => [...prev, { role: 'assistant', content: msg, error: true }])
    } finally {
      setSending(false)
    }
  }

  async function handleReset() {
    const sid = sessionId
    setSessionId(null)
    setMessages([])
    setInput('')
    if (sid) {
      // Best-effort: close the server-side session. A failure here is harmless.
      try {
        await resetChatSession(sid)
      } catch {
        // ignore — the server evicts idle sessions anyway
      }
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Assistant</h1>
          <p className="c360-subtitle">
            Ask questions about your customer 360 data in natural language.
          </p>
        </div>
        <div className="c360-chat-session">
          {sessionId && (
            <>
              <span className="c360-chat-session__label">Session</span>
              <code className="c360-chat-session__id" title={sessionId}>{sessionId}</code>
            </>
          )}
          <Button
            type="button"
            kind="tertiary"
            size="md"
            renderIcon={Reset}
            onClick={() => void handleReset()}
            disabled={sending || (!sessionId && messages.length === 0)}
          >
            Reset
          </Button>
          <Button
            type="button"
            kind="tertiary"
            size="md"
            renderIcon={NetworkOverlay}
            onClick={() => setArchOpen(true)}
          >
            Architecture
          </Button>
        </div>
      </div>

      {archOpen && (
        <Modal
          open
          passiveModal
          size="lg"
          modalHeading="Integration architecture"
          aria-label="Integration architecture"
          closeButtonLabel="Close"
          onRequestClose={() => setArchOpen(false)}
        >
          <img
            className="c360-modal-image"
            src="/chat_rtce.drawio.png"
            alt="Real-time context engine integration architecture"
          />
        </Modal>
      )}

      <div className="c360-chat">
        <div className="c360-chat__scroll" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="c360-chat__empty">
              <div className="c360-chat__empty-icon">
                <Bot size={32} />
              </div>
              <h2 className="c360-chat__greeting">{greeting ?? 'Hi there'}</h2>
              <p className="c360-chat__desc">
                Ask about your customers and accounts. Answers draw on the real-time
                C360 profile data.
              </p>
            </div>
          ) : (
            <ul className="c360-msgs">
              {messages.map((m, i) => (
                <li key={i} className={`c360-msg c360-msg--${m.role}`}>
                  <div className={`c360-msg__bubble${m.error ? ' c360-msg__bubble--error' : ''}`}>
                    {m.content}
                  </div>
                </li>
              ))}
              {sending && (
                <li className="c360-msg c360-msg--assistant">
                  <div className="c360-msg__bubble c360-msg__bubble--thinking">Thinking…</div>
                </li>
              )}
            </ul>
          )}
        </div>

        <form className="c360-composer" onSubmit={handleSubmit}>
          <TextInput
            id="chat-message"
            labelText="Message"
            hideLabel
            placeholder="Ask a question about your customers…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />
          <Button
            type="submit"
            hasIconOnly
            renderIcon={SendAlt}
            iconDescription="Send"
            tooltipPosition="left"
            disabled={sending || !input.trim()}
          />
        </form>
      </div>
    </div>
  )
}
