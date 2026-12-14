# qadevicetracker
QA Device Tracker is a tool which helps the organizations to keep track their real device assets within teams.

The app is called **Device Rack**. It tracks who has which test device. Node + Express + SQLite on the server, React (Vite) on the front.

## First time
    npm install
    npm run build        # installs the client and builds the React app
    node server.js
Open http://localhost:3000

## While changing the UI
Run two terminals:
    node server.js                 # terminal 1, the server on 3000
    npm run dev:client             # terminal 2, the React app on http://localhost:5173

## Where to change things
- Colors, fonts, corners: `client/src/styles/theme.css`
- Layout of components: `client/src/styles/components.css`, `pages.css`
- Pages: `client/src/pages/`, reusable pieces: `client/src/components/`
- Settings: `.env` (see `env.example`)

## Accounts
People register on the login page with their name, designation, @codewave.com email and a password.
Passwords are stored hashed. If someone forgets theirs, an admin sets a new one on **Manage users**.
Admins are the emails listed in `ADMIN_EMAILS` in `.env`.

## Testing on other laptops
See [SHARING.md](SHARING.md) for a public test link (Cloudflare Tunnel), and for the setup
that lives outside the code (Google OAuth client, OpenAI key).

## Going live on a company subdomain
Set `COOKIE_SECURE=true`, add the https address to the Google OAuth client, and point the subdomain at the server.
