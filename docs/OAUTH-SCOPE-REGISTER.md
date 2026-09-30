# OAuth Scope Register

| Scope | Purpose | Feature | Sensitive? | Status |
|---|---|---|---|---|
| `openid` | User authentication | Sign-in | Standard | Required |
| `email` | Account email | Sign-in/session | Standard | Required |
| `profile` | Basic profile display | Dashboard/account | Standard | Required |
| `https://www.googleapis.com/auth/youtube.readonly` | Read channel/video analytics-like public/private channel metadata where permitted | YouTube connection/audit | Sensitive | Use only after legal pages and consent review |

Do not add YouTube write/upload/manage scopes until the exact feature is implemented, tested, justified, and reflected in Privacy Policy + consent demo.
