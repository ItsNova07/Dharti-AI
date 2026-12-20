import { useState } from 'react'
import { FileAudio, Upload } from 'lucide-react'
import Button from '../../components/Button.jsx'
import { ErrorState, Panel } from '../../components/ui.jsx'
import { useResource } from '../../hooks/useResource.js'
import { api } from '../../services/api.js'

export default function BookingIntake({ onDraft }) {
  const callbacks = useResource((signal) => api.callbacks({ signal }))
  const [text, setText] = useState('')
  const [audio, setAudio] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (failure) {
      setError(failure)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Missed calls and AI booking" className="mb-4">
      {callbacks.error ? <ErrorState error={callbacks.error} onRetry={callbacks.reload} /> : callbacks.loading ? <p>Loading callbacks…</p> :
        callbacks.data?.length ? <ul className="mb-4">{callbacks.data.map((call) => (
          <li key={call.id} className="flex flex-wrap items-center gap-2">
            <span>Caller ending {call.phone.slice(-4)}</span>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onDraft({
              source: 'MISSED_CALL', caller_phone_last4: call.phone.slice(-4),
              farmer_id: call.farmer_ids.length === 1 ? call.farmer_ids[0] : null,
            })}>Open draft</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(async () => {
              await api.finishCallback(call.id)
              await callbacks.reload()
            })}>Mark callback done</Button>
          </li>
        ))}</ul> : <p className="mb-3 text-ink-soft">No open callbacks.</p>}
      <div className="flex flex-col gap-2">
        <label className="text-sm">Farmer message
          <textarea className="block w-full rounded-xl border border-line p-2" value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="relative flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-field-600/40 bg-field-100/40 p-4 transition-colors hover:border-field-600 hover:bg-field-100 focus-within:ring-2 focus-within:ring-field-600 has-disabled:cursor-wait">
          <input
            className="sr-only"
            aria-label="Upload Hindi MP3"
            type="file"
            accept=".mp3,audio/mpeg,audio/*"
            disabled={busy}
            onChange={(e) => setAudio(e.target.files[0] ?? null)}
          />
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-field-900 text-lime" aria-hidden="true">
            {audio ? <FileAudio className="size-4" /> : <Upload className="size-4" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold" title={audio?.name}>{audio?.name ?? 'Upload Hindi MP3'}</span>
            <span className="block text-xs text-ink-soft">{audio ? 'Click to choose a different recording' : 'Choose a recording up to 24 MB'}</span>
          </span>
        </label>
        <Button loading={busy} disabled={!audio && !text.trim()} onClick={() => run(async () => {
          const result = await api.extractBooking(text.trim(), audio)
          let translation = null
          if (audio && result.transcript) {
            try {
              translation = await api.translateTranscript(result.transcript)
            } catch {
              // Keep the extracted draft usable and let staff retry translation from the review.
            }
          }
          onDraft({
            ...result.draft,
            heard: result.heard,
            transcript: result.transcript,
            transcript_en: translation?.transcript_en,
            farmer_name_en: translation?.farmer_name,
            village_en: translation?.village,
            can_translate: Boolean(audio),
            source: audio ? 'VOICE_NOTE' : 'WALK_IN',
          })
        })}>Review extracted draft</Button>
        {error && <p role="alert" className="text-clay">{error.message}</p>}
      </div>
    </Panel>
  )
}
