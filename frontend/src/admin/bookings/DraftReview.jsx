import clsx from 'clsx'
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, CalendarClock } from 'lucide-react'
import Button from '../../components/Button.jsx'
import { FormField, Select, TextArea, TextInput, UnitInput } from '../../components/Form.jsx'
import { Panel } from '../../components/ui.jsx'
import { useToast } from '../../components/Toast.jsx'
import { api, USE_MOCKS } from '../../services/api.js'
import { SERVICES } from '../../services/catalog.js'
import { formatRupees } from '../../services/format.js'
import { useAdmin } from '../AdminContext.jsx'
import NewFarmerForm from './NewFarmerForm.jsx'
import FieldSummary from './FieldSummary.jsx'
import { estimateCharge, findMissing, REQUIRED, toFormValues, toPayload } from './draftForm.js'

/**
 * Review one booking request: correct what the AI drafted, save it, verify it.
 * POST /bookings (if not saved yet) -> POST /bookings/{id}/verify -> QUEUED.
 */
export default function DraftReview({ draft, farmers, onFarmerAdded, onSaved, onDeleted, verifiedId, onVerified, onNext, onBack }) {
  const navigate = useNavigate()
  const toast = useToast()
  const { refreshCounts } = useAdmin()

  const [values, setValues] = useState(() => toFormValues(draft))
  const [savedValues, setSavedValues] = useState(() => (draft.id ? toFormValues(draft) : null))
  const [bookingId, setBookingId] = useState(draft.id)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(null) // 'save' | 'verify' | 'delete'
  const [verified, setVerified] = useState(() => verifiedId ? draft : null)
  const [formMessage, setFormMessage] = useState(null)
  const [shakeKey, setShakeKey] = useState(0)
  const formRef = useRef(null)

  const farmer = farmers.find((f) => f.farmer_id === values.farmer_id)
  const field = farmer?.fields.find((fl) => fl.field_id === values.field_id)
  const flagged = (key) => draft.missing_fields?.includes(key)
    && values[key] === toFormValues(draft)[key]
  const dirty = savedValues ? JSON.stringify(savedValues) !== JSON.stringify(values) : true
  const estimate = useMemo(() => estimateCharge(values.service, values.area_acres), [values.service, values.area_acres])
  const locked = Boolean(verified)

  const set = (key) => (e) => {
    const value = e.target.value
    setFormMessage(null)
    setValues((v) => {
      const next = { ...v, [key]: value }
      if (key === 'farmer_id') {
        const f = farmers.find((x) => x.farmer_id === value)
        next.field_id = f?.fields[0]?.field_id ?? ''
        next.village = f?.village ?? next.village
      }
      return next
    })
    setErrors((errs) => ({ ...errs, [key]: undefined, ...(key === 'farmer_id' && { field_id: undefined }) }))
  }

  const focusFirstError = (errs) => {
    const first = REQUIRED.find((k) => errs[k])
    if (first) formRef.current?.querySelector(`[name="${first}"]`)?.focus()
  }

  const handleApiError = (err, action) => {
    if (err.isValidation && Object.keys(err.fieldErrors).length) {
      setErrors(err.fieldErrors)
      setFormMessage(`The server didn't accept this yet. Fix the highlighted ${Object.keys(err.fieldErrors).length === 1 ? 'field' : 'fields'} and ${action} again.`)
      setShakeKey((k) => k + 1)
      focusFirstError(err.fieldErrors)
    } else {
      toast.show({ tone: 'error', title: `Couldn't ${action} this booking`, body: err.message })
    }
  }

  async function save() {
    setBusy('save')
    try {
      const payload = toPayload(values, draft.draft_ref)
      const booking = bookingId ? await api.updateBooking(bookingId, payload) : await api.createBooking({ ...payload, source: draft.source, missing_fields: draft.missing_fields })
      setBookingId(booking.id)
      onSaved(draft.draft_ref, { ...payload, ...booking })
      setSavedValues(values)
      setErrors({})
      toast.show({ tone: 'success', title: 'Draft saved', body: `Saved as ${booking.id}. It still needs verifying.` })
    } catch (err) {
      handleApiError(err, 'save')
    } finally {
      setBusy(null)
    }
  }

  async function deleteDraft() {
    if (busy || !window.confirm('Delete this draft from Booking requests?')) return
    setBusy('delete')
    try {
      if (bookingId) await api.discardBookingDraft(bookingId)
      refreshCounts()
      onDeleted()
    } catch (err) {
      handleApiError(err, 'delete')
    } finally {
      setBusy(null)
    }
  }

  async function verify() {
    const missing = findMissing(values)
    if (Object.keys(missing).length) {
      setErrors(missing)
      const n = Object.keys(missing).length
      setFormMessage(`Fill the ${n === 1 ? 'highlighted field' : `${n} highlighted fields`} before verifying.`)
      setShakeKey((k) => k + 1)
      focusFirstError(missing)
      return
    }
    setBusy('verify')
    try {
      const payload = toPayload(values, draft.draft_ref)
      let id = bookingId
      if (!id) {
        const created = await api.createBooking({ ...payload, source: draft.source, missing_fields: draft.missing_fields })
        id = created.id
        setBookingId(id)
        onSaved(draft.draft_ref, { ...payload, ...created })
      }
      const booking = await api.verifyBooking(id, payload)
      setVerified(booking)
      onSaved(draft.draft_ref, { ...payload, ...booking })
      setSavedValues(values)
      setErrors({})
      onVerified?.(draft.draft_ref, booking)
      refreshCounts()
      toast.show({ tone: 'success', title: 'Booking verified', body: `${booking.id} is verified and ready for scheduling.` })
    } catch (err) {
      handleApiError(err, 'verify')
    } finally {
      setBusy(null)
    }
  }

  const status = verified?.status ?? 'PENDING_VERIFICATION'

  return (
    <div className="flex flex-col gap-3">
      {onBack ? (
        <button type="button" onClick={onBack} className="press -ml-1 inline-flex h-9 w-fit items-center gap-1.5 rounded-full px-2 text-[0.875rem] font-medium text-ink-soft hover:text-ink lg:hidden">
          <ArrowLeft className="size-4" aria-hidden /> All requests
        </button>
      ) : null}

      <FieldSummary draft={draft} values={values} farmer={farmer} field={field} status={status} />

      {!locked && <NewFarmerForm
        disabled={Boolean(busy)}
        suggested={!values.farmer_id && draft.can_translate && draft.heard?.farmer ? {
          name: draft.farmer_name_en ?? draft.heard.farmer,
          phone: draft.heard.phone,
          village: draft.village_en ?? values.village,
        } : null}
        existingFarmers={farmers}
        onAdded={(added) => {
        onFarmerAdded(added)
        setValues((current) => ({ ...current, farmer_id: added.farmer_id, field_id: added.fields[0].field_id, village: added.village }))
        setErrors((current) => ({ ...current, farmer_id: undefined, field_id: undefined, village: undefined }))
      }} />}
      <Panel title="Check the details" description={locked ? 'Verified. These details are now in the queue.' : 'Correct anything the assistant misheard. Amber fields were not in the request.'}>
        <form
          ref={formRef}
          onSubmit={(e) => {
            e.preventDefault()
            verify()
          }}
          noValidate
        >
          <fieldset disabled={locked || Boolean(busy)} className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
            <FormField label="Farmer" error={errors.farmer_id} flagged={flagged('farmer_id')} flagText="Caller not recognised">
              {(p) => (
                <Select {...p} name="farmer_id" value={values.farmer_id} onChange={set('farmer_id')}>
                  <option value="">Choose a farmer</option>
                  {farmers.map((f) => (
                    <option key={f.farmer_id} value={f.farmer_id}>
                      {f.name}, {f.village} ({f.farmer_id})
                    </option>
                  ))}
                </Select>
              )}
            </FormField>

            <FormField label="Field" error={errors.field_id} flagged={flagged('field_id')}>
              {(p) => (
                <Select {...p} name="field_id" value={values.field_id} onChange={set('field_id')} disabled={!farmer}>
                  <option value="">{farmer ? 'Choose a field' : 'Choose the farmer first'}</option>
                  {farmer?.fields.map((fl) => (
                    <option key={fl.field_id} value={fl.field_id}>
                      {fl.name} ({fl.area_acres} acres)
                    </option>
                  ))}
                </Select>
              )}
            </FormField>

            <FormField label="Service" error={errors.service} flagged={flagged('service')}>
              {(p) => (
                <Select {...p} name="service" value={values.service} onChange={set('service')}>
                  <option value="">Choose a service</option>
                  {Object.entries(SERVICES).map(([code, s]) => (
                    <option key={code} value={code}>
                      {s.label}, ₹{(s.rate_paise / 100).toLocaleString('en-IN')} per {s.unit}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>

            <FormField
              label="Area"
              error={errors.area_acres}
              flagged={flagged('area_acres')}
              flagText={draft.area_hint ? `Farmer said ${draft.area_hint.value} ${draft.area_hint.unit}` : undefined}
              hint={field ? `${field.name} is ${field.area_acres} acres on record.` : undefined}
            >
              {(p) => (
                <div className="flex flex-col gap-2">
                  <UnitInput {...p} name="area_acres" inputMode="decimal" unit="acres" value={values.area_acres} onChange={set('area_acres')} placeholder="0" />
                  {draft.area_hint && !values.area_acres && !locked ? (
                    <button
                      type="button"
                      onClick={() => set('area_acres')({ target: { value: String(draft.area_hint.acres) } })}
                      className="press w-fit rounded-full bg-amber-soft px-3 py-1.5 text-left text-[0.8125rem] font-medium text-amber hover:bg-[#efdfb6]"
                    >
                      Use {draft.area_hint.acres} acres ({draft.area_hint.rule})
                    </button>
                  ) : null}
                </div>
              )}
            </FormField>

            <FormField
              label="Requested start"
              error={errors.requested_start}
              flagged={flagged('requested_start')}
              flagText="Day unclear"
              hint={draft.ambiguity && !values.requested_start ? draft.ambiguity : 'India time. The schedule may move this to the nearest free slot.'}
            >
              {(p) => <TextInput {...p} type="datetime-local" name="requested_start" value={values.requested_start} onChange={set('requested_start')} />}
            </FormField>

            <FormField label="Village *" error={errors.village}>
              {(p) => <TextInput {...p} name="village" value={values.village} onChange={set('village')} autoComplete="off" />}
            </FormField>

            {USE_MOCKS && (
              <FormField label="Operator notes" className="sm:col-span-2" hint="Demo only">
                {(p) => <TextArea {...p} name="notes" rows={2} value={values.notes} onChange={set('notes')} />}
              </FormField>
            )}
          </fieldset>

          {verified ? (
            <VerifiedBar booking={verified} onQueue={() => navigate('/admin/schedule')} onNext={onNext} />
          ) : (
            <div className="mt-6 flex flex-col gap-4 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-[0.875rem]">
                {formMessage ? (
                  <p key={shakeKey} className="animate-[shake_320ms_ease] font-medium text-clay" role="alert">
                    {formMessage}
                  </p>
                ) : (
                  <p className="text-ink-soft">
                    {bookingId ? (dirty ? `Saved as ${bookingId}, with unsaved changes.` : `Saved as ${bookingId}.`) : 'Not saved yet.'}
                    {estimate ? (
                      <span className="block text-ink">
                        Estimated charge <span className="tabular font-semibold">{formatRupees(estimate.paise)}</span>
                        <span className="text-ink-soft"> ({estimate.basis})</span>
                      </span>
                    ) : null}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">
                <Button variant="outline" className="text-clay" onClick={deleteDraft} loading={busy === 'delete'} disabled={Boolean(busy)}>
                  Delete draft
                </Button>
                <Button variant="outline" onClick={save} loading={busy === 'save'} disabled={!dirty || Boolean(busy)}>
                  {bookingId && !dirty ? 'Saved' : 'Save draft'}
                </Button>
                <Button type="submit" variant="affirm" icon={Check} loading={busy === 'verify'} disabled={Boolean(busy)}>
                  Verify booking
                </Button>
              </div>
            </div>
          )}
        </form>
      </Panel>
    </div>
  )
}

function VerifiedBar({ booking, onQueue, onNext }) {
  return (
    <div className={clsx('mt-6 flex animate-[rise-in_320ms_var(--ease-out-soft)] flex-col gap-4 rounded-[var(--radius-card)] bg-field-100 p-4 sm:flex-row sm:items-center sm:p-5')} role="status">
      <div className="flex flex-1 items-center gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-lime text-lime-ink">
          <Check className="size-5" strokeWidth={2.4} aria-hidden />
        </span>
        <div>
          <p className="text-[0.8125rem] text-field-800">Verified and queued</p>
          <p className="tabular text-[1.75rem] leading-none font-light tracking-[-0.03em] text-ink">{booking.id}</p>
          <p className="mt-1 text-[0.8125rem] text-ink-soft">{booking.queue_position ? `Number ${booking.queue_position} in the queue. ` : ''}The admin approves its slot next.</p>
        </div>
      </div>
      <div className="flex gap-2 max-sm:[&>*]:flex-1">
        {onNext ? (
          <Button variant="outline" onClick={onNext}>
            Next request
          </Button>
        ) : null}
        <Button icon={CalendarClock} onClick={onQueue}>
          Open the queue
        </Button>
      </div>
    </div>
  )
}
