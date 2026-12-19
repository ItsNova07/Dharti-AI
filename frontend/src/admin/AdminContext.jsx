import { createContext, useContext } from 'react'

// Shared across admin pages: nav counts and who is signed in.
// Pages call refreshCounts() after verifying, approving or recording payments.
export const AdminContext = createContext({ counts: null, refreshCounts: () => {}, staff: null })
export const useAdmin = () => useContext(AdminContext)
