# Google OAuth / YouTube API Verification Checklist — AethexFlow

## Required public URLs

- Homepage: `https://aethexflow.online/`
- Privacy Policy: `https://aethexflow.online/privacy/`
- Terms: `https://aethexflow.online/terms/`
- Data deletion: `https://aethexflow.online/data-deletion/`
- Cookie policy: `https://aethexflow.online/cookie-policy/`
- Refund policy: `https://aethexflow.online/refund-policy/`

## OAuth consent screen

- App name: `AethexFlow AI`
- User support email: owner/support email
- Developer contact email: owner/support email
- Authorized domain: `aethexflow.online`
- Homepage URI: `https://aethexflow.online/`
- Privacy policy URI: `https://aethexflow.online/privacy/`
- Terms URI: `https://aethexflow.online/terms/`

## Initial minimum scopes

Start with the smallest useful set:

- `openid`
- `email`
- `profile`
- `https://www.googleapis.com/auth/youtube.readonly` only when YouTube channel data is actually needed.

Do not request write/upload scopes until a real feature needs them and policy text/screenshots are ready.

## Required behavior before submission

- OAuth callback works on production domain.
- Logout clears session cookie.
- User can revoke/disconnect Google account.
- Data deletion URL is public and working.
- Privacy policy clearly explains Google/YouTube data use, storage, sharing, retention, deletion, and Limited Use.
- App UI must not show fake YouTube analytics.
- If YouTube data is displayed, label YouTube as the source.

## Demo video checklist

Record a short screen capture showing:

1. Open `https://aethexflow.online/`.
2. Open Privacy/Terms/Data deletion links from footer or account area.
3. Click Connect Google.
4. Google consent screen appears with AethexFlow identity.
5. Complete login with a test user.
6. Show authenticated dashboard state.
7. Show what YouTube data is fetched and why.
8. Show logout.
9. Show data deletion page.

## Final gate

Do not mark Google OAuth as verified until Google Cloud Console status shows verified/approved for the requested scopes.
