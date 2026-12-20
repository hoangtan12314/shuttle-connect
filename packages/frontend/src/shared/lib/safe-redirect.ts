// Where to go after signing in. Only a path inside this app: anything else (another site,
// "//evil.example", a backslash trick) falls back to the home page.
export function safeRedirect(target: unknown): string {
  if (typeof target !== 'string') return '/';
  // Browsers delete tabs and newlines from a URL before reading it, so "/\t/evil.example" is
  // really "//evil.example". No real path of ours contains whitespace or a control character
  // (a space would be written %20), so refuse them all rather than list the dangerous ones.
  if (/[\s\p{Cc}]/u.test(target)) return '/';
  return /^\/(?![/\\])[^\\]*$/.test(target) ? target : '/';
}
