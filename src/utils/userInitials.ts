/**
 * Default profile avatar text: up to two initials from the user's name; when no
 * name is set, falls back to the first letter of the e-mail address.
 */
export function userInitials(name?: string, email?: string): string {
  const clean = (name || '').trim();
  if (clean) {
    return clean
      .split(/\s+/)
      .map((part) => part[0] || '')
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }
  const mail = (email || '').trim();
  return (mail[0] || 'U').toUpperCase();
}
