import { useState } from 'react'
import { Languages, Mic, PhoneMissed, PenLine } from 'lucide-react'
import FieldMap from '../../components/FieldMap.jsx'
import StatusBadge from '../../components/StatusBadge.jsx'
import { DRAFT_SOURCES, serviceLabel } from '../../services/catalog.js'
import { formatAcres, formatDateTime, formatRelative, fromLocalInputValue } from '../../services/format.js'
import { hashSeed } from './draftForm.js'
import { api } from '../../services/api.js'

const SOURCE_ICONS = { VOICE_NOTE: Mic, MISSED_CALL: PhoneMissed, WALK_IN: PenLine }

/**
 * The green "field" header of a booking review: what was asked for, drawn over
 * an aerial sketch of the field, with the farmer's own words underneath.
 */
export default function FieldSummary({ draft, values, farmer, field, status }) {
  const [showEnglish, setShowEnglish] = useState(Boolean(draft.can_translate && draft.transcript_en))
  const [english, setEnglish] = useState(draft.transcript_en)
  const [translating, setTranslating] = useState(false)
  const [translationError, setTranslationError] = useState('')
  const SourceIcon = SOURCE_ICONS[draft.source] ?? PenLine
  const startIso = fromLocalInputValue(values.requested_start)

  async function toggleLanguage() {
    if (english) {
      setShowEnglish((shown) => !shown)
      return
    }
    setTranslating(true)
    setTranslationError('')
    try {
      const translation = await api.translateTranscript(draft.transcript)
      setEnglish(translation.transcript_en)
      setShowEnglish(true)
    } catch (error) {
      setTranslationError(error.message)
    } finally {
      setTranslating(false)
    }
  }

  return (
    <section className="relative isolate overflow-hidden rounded-[var(--radius-panel)] bg-field-900 text-white">
      <FieldMap seed={hashSeed(values.field_id || draft.draft_ref)} pivot={{ x: 0.74, y: 0.42 }} />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(19_37_26/0.15)_0%,rgb(19_37_26/0.05)_40%,rgb(19_37_26/0.75)_100%)]" aria-hidden />

      <div className="relative flex min-h-[19rem] flex-col p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <span className="glass inline-flex h-8 min-w-0 items-center gap-2 rounded-full px-3 text-[0.8125rem] font-medium whitespace-nowrap">
            <SourceIcon className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden />
            <span className="truncate">{DRAFT_SOURCES[draft.source]}</span>
            <span className="hidden text-white/65 sm:inline">{formatRelative(draft.received_at)}</span>
          </span>
          <StatusBadge status={status} className="shadow-sm" />
        </div>

        <div className="mt-6 max-w-[34rem]">
          <h2 className="text-[2rem] leading-[1.05] font-light tracking-[-0.035em] sm:text-[2.625rem]">
            {farmer?.name ?? 'Farmer not identified'}
          </h2>
          <p className="mt-1.5 text-[0.9375rem] text-white/75">
            {farmer ? `${values.village || farmer.village}, phone ending ${farmer.phone_last4}` : draft.caller_phone_last4 ? `Called from a number ending ${draft.caller_phone_last4}. Match them to a farmer below.` : 'Choose the farmer below.'}
          </p>
          {!farmer && draft.heard?.farmer && (
            <p className="mt-1 text-sm text-white/75">Name heard: {draft.farmer_name_en ?? draft.heard.farmer}. Confirm the matching farmer below.</p>
          )}
          {!values.service && draft.heard?.equipment && (
            <p className="mt-1 text-sm text-white/75">Equipment heard: {draft.heard.equipment}. Confirm the service below.</p>
          )}
        </div>

        <dl className="mt-5 flex flex-wrap gap-2">
          {[
            ['Service', values.service ? serviceLabel(values.service) : 'Not set'],
            ['Area', values.area_acres ? formatAcres(values.area_acres) : 'Not set'],
            ['Wants it', startIso ? formatDateTime(startIso) : 'Not set'],
            ['Field', field ? `${field.name}, ${formatAcres(field.area_acres)}` : 'Not set'],
          ].map(([label, value]) => (
            <div key={label} className="glass rounded-2xl px-3.5 py-2">
              <dt className="text-[0.6875rem] text-white/65">{label}</dt>
              <dd className={value === 'Not set' ? 'text-[0.875rem] font-semibold text-[#f6d48b]' : 'tabular text-[0.875rem] font-semibold'}>{value}</dd>
            </div>
          ))}
        </dl>

        <div className="min-h-6 flex-1" aria-hidden />

        {draft.transcript ? (
          <figure className="glass rounded-2xl p-4 pt-3.5">
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.75rem] text-white/65">
                What the farmer said
                {draft.transcript_is_fixture ? (
                  <span className="rounded-full bg-white/12 px-2 py-0.5 text-white/80" title="Fixture transcript, not live speech-to-text">
                    Sample transcript
                  </span>
                ) : null}
              </figcaption>
              {english || draft.can_translate ? (
                <button
                  type="button"
                  onClick={toggleLanguage}
                  disabled={translating}
                  aria-pressed={showEnglish}
                  className="press inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/12 px-2.5 text-[0.75rem] font-semibold hover:bg-white/20"
                >
                  <Languages className="size-3.5" aria-hidden />
                  {translating ? 'Translating…' : showEnglish ? 'Show Hindi' : 'Show English'}
                </button>
              ) : null}
            </div>
            <blockquote lang={showEnglish ? 'en' : 'hi'} className="text-[1rem] leading-relaxed text-white">
              {showEnglish ? english : draft.transcript}
            </blockquote>
            {translationError && <p role="alert" className="mt-2 text-sm text-[#f6d48b]">{translationError}</p>}
          </figure>
        ) : null}
      </div>
    </section>
  )
}
