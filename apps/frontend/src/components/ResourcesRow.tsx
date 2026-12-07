import { useEffect, useState } from 'react'
import { ArrowRight, DataBase, Layers, Flash, Events } from '@carbon/icons-react'
import { InlineLoading, Tile } from '@carbon/react'
import { getResources } from '../api/analytics'
import { nf } from '../lib/format'
import type { ResourceStage } from '../types/analytics'
import '../styles/pages.css'

const ICONS = {
  capture: DataBase,
  transport: Events,
  transform: Layers,
  serve: Flash,
} as const

function ResourceCard({ stage }: { stage: ResourceStage }) {
  const Icon = ICONS[stage.stage]
  return (
    <Tile className={`c360-resource${stage.available ? '' : ' c360-resource--unavailable'}`}>
      <div className="c360-resource__head">
        <span className="c360-resource__icon">
          <Icon size={16} />
        </span>
        {stage.title}
      </div>
      <div className="c360-resource__value">
        {stage.count != null ? `${nf.format(stage.count)} ${stage.noun}` : `— ${stage.noun}`}
      </div>
      <div className="c360-resource__detail">{stage.detail}</div>
    </Tile>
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

  if (stages === null) return <InlineLoading description="Loading resources…" />
  if (stages.length === 0) return null

  return (
    <>
      <h2 className="c360-resources-title">Streamhouse Resources</h2>
      <section className="c360-resources" aria-label="Streamhouse resources">
        {stages.map((s, i) => (
          <div key={s.stage} style={{ display: 'contents' }}>
            {i > 0 && <ArrowRight size={16} className="c360-resources__arrow" aria-hidden="true" />}
            <ResourceCard stage={s} />
          </div>
        ))}
      </section>
    </>
  )
}
