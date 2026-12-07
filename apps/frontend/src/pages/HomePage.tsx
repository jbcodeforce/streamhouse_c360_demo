import { Button, Tag, Tile } from '@carbon/react'
import { Chip, DataBase, Flow, Security } from '@carbon/icons-react'
import { Link } from 'react-router-dom'
import '../styles/pages.css'

const capabilities = [
  {
    Icon: DataBase,
    title: 'Capture',
    desc: 'Kafka source connectors stream changes from operational databases (PostgreSQL, Db2) via CDC.',
  },
  {
    Icon: Flow,
    title: 'Transport',
    desc: 'Kafka brokers and topics carry the records, with contracts enforced in Schema Registry.',
  },
  {
    Icon: Chip,
    title: 'Transform',
    desc: 'Confluent Cloud for Flink builds golden records and business events as a star schema.',
  },
  {
    Icon: Security,
    title: 'Serve & Govern',
    desc: 'Flink queries, sink connectors and Tableflow serve fresh context to apps, agents and Iceberg tables.',
  },
]

export default function HomePage() {
  return (
    <div className="c360-home">
      <section className="c360-hero">
        <Tag type="blue">Streamhouse on Confluent Cloud</Tag>
        <h1 className="c360-hero__title">Customer 360 Streaming Demonstration</h1>
        <p className="c360-hero__lede">
          A reference implementation of the{' '}
          <a href="https://streamhouse.com" target="_blank" rel="noopener noreferrer">
            Streamhouse architecture
          </a>{' '}
          on the Confluent Cloud stack — continuously capturing, governing and
          serving business facts so every application, agent and analytics
          consumer works from the same trusted, fresh context.
        </p>
        <figure className="c360-hero__scene">
          <img
            src="/hero_streamhouse.svg"
            alt="Isometric view of the data flow: the transaction app and PostgreSQL feed Debezium CDC, Kafka topics and Flink, then the Iceberg data lake, the Lightning / RTCE serving layer queried by an AI agent, and a BI dashboard reading golden records."
          />
        </figure>
      </section>

      <section className="c360-section">
        <h2 className="c360-section__title">What this demo shows</h2>
        <p className="c360-section__body">
          <strong>The goal: synchronize a change in business state everywhere it is used.</strong>{' '}
          Transactional microservices write customers, accounts and transactions to a
          SQL database. Change Data Capture streams those changes into Kafka, Flink
          enriches them into a Customer 360 profile, and the same golden records are
          served to this web app, to AI agents (via <strong>Flink snapshot queries, real-time context engine or Lightning tables</strong>), and to Iceberg tables in object
          storage — with no second set of copies or pipelines.
        </p>
      </section>

      <section className="c360-section">
        <h2 className="c360-section__title">Architecture on the Confluent stack</h2>
        <Tile>
          <figure className="c360-arch" style={{ margin: 0 }}>
            <img
              src="/stream-cc-arch.drawio.png"
              alt="Streamhouse reference architecture mapped onto Confluent Cloud components: capture, transport, transform, serve and govern."
            />
            <figcaption>
              Capture → Transport → Transform → Serve, governed end-to-end by Schema
              Registry.
            </figcaption>
          </figure>
        </Tile>
      </section>

      <section className="c360-section">
        <h2 className="c360-section__title">The four stages</h2>
        <div className="c360-cards">
          {capabilities.map(({ Icon, title, desc }) => (
            <Tile key={title}>
              <div className="c360-card__icon">
                <Icon size={24} />
              </div>
              <h3 className="c360-card__title">{title}</h3>
              <p className="c360-card__desc">{desc}</p>
            </Tile>
          ))}
        </div>
      </section>

      <section className="c360-section">
        <h2 className="c360-section__title">Explore the demo</h2>
        <div className="c360-links">
          <Button as={Link} to="/analytics">Open the C360 Dashboard</Button>
          <Button as={Link} to="/data-products" kind="tertiary">View Data Products</Button>
          <Button as={Link} to="/customers" kind="tertiary">Browse Customers</Button>
          <Button as={Link} to="/chat" kind="tertiary">Ask the Assistant</Button>
        </div>
      </section>
    </div>
  )
}
