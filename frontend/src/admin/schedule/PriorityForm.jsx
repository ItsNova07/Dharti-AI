import { useState } from 'react'
import { ArrowUpDown } from 'lucide-react'
import Button from '../../components/Button.jsx'
import { FormField, Select, TextArea } from '../../components/Form.jsx'

// Common reasons, so the admin rarely has to type. Any text is accepted.
const QUICK_REASONS = ['Crop deadline', 'Rain expected', 'Machine already nearby', 'Earlier slot missed by us']

/**
 * Inline form to move a queued booking. The reason is required: the README asks
 * that every manual priority change is logged with who, why and when.
 */
export default function PriorityForm({ booking, queueLength, onSubmit, onCancel }) {
  const defaultTarget = booking.queue_position > 1 ? booking.queue_position - 1 : 2
  const [position, setPosition] = useState(String(Math.min(defaultTarget, queueLength)))
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (reason.trim().length < 5) {
      setErrors({ reason: 'Write why this booking is moving, so others can see it later.' })
      return
    }
    setSaving(true)
    const result = await onSubmit({ queue_position: Number(position), reason: reason.trim() })
    setSaving(false)
    if (result?.fieldErrors) setErrors(result.fieldErrors)
  }

  return (
    <form onSubmit={submit} noValidate className="animate-[rise-in_240ms_var(--ease-out-soft)] rounded-[var(--radius-card)] bg-inset p-4 ring-1 ring-inset ring-line sm:p-5">
      <p className="mb-4 text-[0.875rem] text-ink-soft">
        Moving {booking.farmer_name} from position {booking.queue_position}. Everyone in between shifts by one.
      </p>
      <div className="grid gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <FormField label="New position" error={errors.queue_position}>
          {(p) => (
            <Select {...p} value={position} onChange={(e) => setPosition(e.target.value)}>
              {Array.from({ length: queueLength }, (_, i) => i + 1)
                .filter((n) => n !== booking.queue_position)
                .map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? '1, the front' : n}
                  </option>
                ))}
            </Select>
          )}
        </FormField>
        <FormField label="Reason" error={errors.reason} hint="Shown on the booking and kept in the log.">
          {(p) => (
            <div className="flex flex-col gap-2">
              <TextArea
                {...p}
                rows={2}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value)
                  setErrors({})
                }}
                placeholder="Wheat must be sown before the 10th"
                error={errors.reason}
              />
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setReason((cur) => (cur.trim() ? `${cur.trim()}. ${r}` : r))
                      setErrors({})
                    }}
                    className="press rounded-full bg-surface px-2.5 py-1 text-[0.75rem] font-medium text-ink-soft ring-1 ring-line hover:text-ink"
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}
        </FormField>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" size="sm" icon={ArrowUpDown} loading={saving}>
          Move booking
        </Button>
      </div>
    </form>
  )
}
