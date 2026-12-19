import { useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/Button.jsx'
import { FormField, TextInput } from '../../components/Form.jsx'
import { api } from '../../services/api.js'
import { rupeesToPaise } from '../../services/format.js'

export default function InvoiceForm({ job }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const discount = rupeesToPaise(data.get('discount') || '0')
    if (discount == null || discount < 0) {
      setError('Enter a valid discount in rupees.')
      return
    }
    setBusy(true)
    setError('')
    try {
      setResult(await api.issueInvoice(job.job_id, {
        approved_excluded_minutes: Number(data.get('excluded') || 0),
        discount_paise: discount,
        discount_reason: data.get('reason').trim() || null,
      }))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  if (result) return <p className="mt-4" role="status">Invoice {result.id} saved. <Link className="underline" to="/admin/billing">Open billing</Link></p>
  return (
    <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
      <h3 className="font-semibold">Issue invoice</h3>
      {job.stuck_minutes > 0 && <FormField label="Approved excluded minutes">
        {(props) => <TextInput {...props} name="excluded" type="number" min="0" max={job.stuck_minutes} defaultValue="0" required />}
      </FormField>}
      <FormField label="Discount in rupees">{(props) => <TextInput {...props} name="discount" type="number" min="0" step="0.01" />}</FormField>
      <FormField label="Discount reason">{(props) => <TextInput {...props} name="reason" />}</FormField>
      {error && <p role="alert" className="text-clay">{error}</p>}
      <Button type="submit" variant="affirm" loading={busy}>Save invoice</Button>
    </form>
  )
}
