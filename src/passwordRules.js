export const passwordRules = [
  { id: 'length', label: 'At least 8 characters', test: (value) => value.length >= 8 },
  { id: 'lower', label: 'A lowercase letter', test: (value) => /[a-z]/.test(value) },
  { id: 'upper', label: 'An uppercase letter', test: (value) => /[A-Z]/.test(value) },
  { id: 'number', label: 'A number', test: (value) => /\d/.test(value) },
  { id: 'symbol', label: 'A symbol (e.g. ! @ # $)', test: (value) => /[^A-Za-z0-9]/.test(value) },
]

export function failedPasswordRules(password, email = '') {
  const failed = passwordRules.filter((rule) => !rule.test(password)).map((rule) => rule.id)
  const local = email.split('@')[0].toLowerCase()
  if (local.length >= 4 && password.toLowerCase().includes(local)) failed.push('email')
  return failed
}
