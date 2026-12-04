import { useEffect, useState } from 'react'
import { ArrowRight, Database, Layers, Radio, Zap } from 'lucide-react'
import { getResources } from '../api/analytics'
import { nf } from '../lib/format'
import type { ResourceStage } from '../types/analytics'

const ICONS = {
  capture: Database,
  transport: Radio,
  transform: Layers,
  serve: Zap,
} as const

function ResourceCard({ stage }: { stage: ResourceStage }) {
  const Icon = ICONS[stage.stage]
  return (
    <div className={`resource-card${stage.available ? '' : ' resource-card--unavailable'}`}>
      <div className="resource-card__head">
        <span className="resource-card__icon">
          <Icon size={14} />
        </span>
        {stage.title}
      </div>
      <div className="resource-card__value">
        {stage.count != null ? `${nf.format(stage.count)} ${stage.noun}` : `— ${stage.noun}`}
      </div>
      <div className="resource-card__detail">{stage.detail}</div>
    </div>
  )
}

/** Header row presenting the demonstration's current resources, stage by stage. */
export default function ResourcesRow() {
  const [stages, setStages] = useState<ResourceStage[] | null>(null)

  useEffect(() => {
    let cancelled = false
    getResources()
      .then((r) => {
        if (!cancelled) setStages(r.stages)
      })
      .catch(() => {
        if (!cancelled) setStages([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (stages === null) return <div className="status-msg">Loading resources…</div>
  if (stages.length === 0) return null

  return (
    <>
      <h2 className="resources-title">Streamhouse Resources</h2>
      <section className="resources-row" aria-label="Streamhouse resources">
        {stages.map((s, i) => (
          <div key={s.stage} style={{ display: 'contents' }}>
            {i > 0 && <ArrowRight size={16} className="resources-row__arrow" aria-hidden="true" />}
            <ResourceCard stage={s} />
          </div>
        ))}
      </section>
    </>
  )
}
