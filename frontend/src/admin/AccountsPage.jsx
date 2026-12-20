import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import Button from '../components/Button.jsx'
import { FormField, Select, TextInput } from '../components/Form.jsx'
import { PageHeader, Panel } from '../components/ui.jsx'
import { api, USE_BACKEND_DEMO } from '../services/api.js'

export default function AccountsPage() {
  const { user } = useAuth()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  if (user.accountRole !== 'owner') return <Navigate to="/admin" replace />

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setMessage(null)
    try {
      const account = await api.createAccount(Object.fromEntries(new FormData(form)))
      form.reset()
      setMessage({ text: 'Account created for ' + account.email + '.' })
    } catch (error) {
      setMessage({ error: true, text: error.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Manage accounts" description="Create an Office Staff or Operator sign-in." />
      <Panel title="New account">
        {USE_BACKEND_DEMO ? <p>Sign in with a Supabase Owner account to create staff and operator accounts. The local demo uses its built-in test accounts.</p> : (
          <form className="flex max-w-lg flex-col gap-4" onSubmit={submit}>
            <FormField label="Name">{(props) => <TextInput {...props} name="name" required maxLength={120} />}</FormField>
            <FormField label="Email">{(props) => <TextInput {...props} name="email" type="email" required />}</FormField>
            <FormField label="Role">{(props) => <Select {...props} name="role"><option value="staff">Office staff</option><option value="operator">Operator</option></Select>}</FormField>
            <FormField label="Initial password">{(props) => <TextInput {...props} name="password" type="password" autoComplete="new-password" required minLength={12} />}</FormField>
            {message && <p className={message.error ? 'text-clay' : 'text-field-700'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
            <Button type="submit" variant="affirm" loading={busy}>Create account</Button>
          </form>
        )}
      </Panel>
    </>
  )
}
