# Sharing a local build for testing

How to let other laptops use the Device Rack app while it runs on your machine.

## Option 1: a public link with Cloudflare Tunnel (works on any network)

Use this one on the office Wi-Fi. Laptops there can't reach each other directly
(see Option 2).

Run these in a terminal (in the Claude desktop app, use the **Terminal** panel, not the chat box).

1. Keep the app running on port 3000. If it isn't running, start it from the project folder:

       npm start

2. Open a **second terminal tab** for the tunnel. It keeps running.
3. Install the tunnel tool (one time only):

       brew install cloudflared

4. Start the tunnel:

       cloudflared tunnel --url http://localhost:3000

   After a few seconds it prints a link like `https://some-random-words.trycloudflare.com`.
5. Share that link. It opens on any laptop, on any network.
6. When testing is done, press **Ctrl + C** in the tunnel tab. The link stops working right away.

Good to know:
- The link works only while the server and the tunnel are both running and your Mac is awake.
- Each run gives a **new** link, so share the new one each time.

## Option 2: same network address (only if the Wi-Fi allows it)

Find your machine's address:

    ipconfig getifaddr en0

Other laptops open `http://<that address>:3000`. Type `http://`, not `https://`.

On the office Wi-Fi this did **not** work. Requests from other laptops never reached the
machine, most likely because the Wi-Fi keeps devices apart ("client isolation"). Use Option 1 there.

If it fails on another network, check:
- Both laptops are on the same network, and their addresses start the same way, for example `192.168.0.`.
- On a Mac, the browser is allowed in **System Settings → Privacy & Security → Local Network**.
- No VPN is on.
- Don't use ping to test: the macOS firewall's stealth mode ignores it, even when the app is reachable.

## Before you share a link

- **Anyone with the link can register.** Registration only checks that the email ends in
  `@codewave.com`; it never confirms the inbox, so a made-up address gets in. Share the link
  only with testers, and stop the tunnel when you're done.
- **Testers use the real data** in `tracker.db`: real names, devices and history. For test
  scenarios, consider running a separate copy with its own database.
- **Sign-in codes:** with `MAIL_ENABLED=false`, the 6-digit codes appear only in the server's
  terminal, not in testers' inboxes. Read them out, or turn email on.

## Setup that lives outside the code

These are set up in other services, so they don't travel with the code. Copy the `.env` file
when moving the app to another machine. Never commit `.env` or paste its values anywhere.

### Google sign-in (Google Cloud OAuth client)

- The app reads the OAuth client ID from `GOOGLE_CLIENT_ID` in `.env`.
- Google shows the **Continue with Google** button only on addresses listed under the client's
  **Authorized JavaScript origins** in Google Cloud. Add every address the app runs at: a fixed
  tunnel domain, the company subdomain, a hosted URL.
- Quick tunnel links change every run, so Google sign-in won't show on them. Use email and
  password there.
- Raw network addresses like `192.168.0.143` aren't accepted as origins.

### AI features (OpenAI API key)

- **Fill with AI** and **Add with AI** use OpenAI. The key goes in `OPENAI_API_KEY`, and
  optionally the model in `OPENAI_MODEL` (default `gpt-4o-mini`).
- With no key, the AI buttons are switched off. With a wrong key, the app says
  "OpenAI rejected the API key".
- Restart the server after changing `.env`.
