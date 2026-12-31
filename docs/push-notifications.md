# Push notifications setup

Push uses the Web Push protocol (VAPID) with the service worker built from
`src/sw.ts`. Delivery is performed server-side by the `notification-dispatch`
Edge Function using the `web-push` library.

## 1. Generate a VAPID key pair

```bash
npx web-push generate-vapid-keys
```

- **Public key** → `VITE_VAPID_PUBLIC_KEY` in `.env` and in GitHub repository
  variables/secrets (it is public, it identifies your server).
- **Private key** → Supabase Edge Function secret `VAPID_PRIVATE_KEY` only.
  Never commit it or put it in frontend env.
- `VAPID_SUBJECT` → `mailto:admin@yourdomain.com`.

```bash
npx supabase secrets set \
  VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:admin@yourdomain.com
```

## 2. Enable notifications in the app

- Customer **Profile → Notifications** requests browser permission and calls
  `PushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`.
  The subscription (`endpoint`, `p256dh`, `auth`) is stored via an RPC in
  `push_subscriptions`.
- Toggling either preference off or disabling push removes the subscription
  server-side and unsubscribes the browser.

## 3. Event flow

1. A business event (voucher issued, voucher expiring in 3 days, stamp earned,
   adjustment) inserts a row into `notification_events` with status `PENDING`.
2. The scheduled `notification-dispatch` function runs every minute:
   - `expire_vouchers()` — marks overdue vouchers `EXPIRED` and emits events;
   - `enqueue_voucher_expiry_reminders(3)` — reminders 3 days ahead, deduplicated;
   - claims up to 100 `PENDING` events, sends Web Push to each active
     subscription, marks `SENT` or `FAILED` (retry up to `MAX_ATTEMPTS = 3`).
3. Expired endpoints (HTTP 404/410) are marked inactive.

See [supabase-setup.md](supabase-setup.md#7-schedule-notification-dispatch) for
the cron schedule.

## 4. Platform notes

- **Desktop Chrome/Edge/Firefox**: works on `http://localhost` during
  development and on HTTPS in production.
- **Android Chrome**: works in the browser and when installed.
- **iOS Safari**: Web Push only works after the PWA is added to the Home
  Screen (iOS 16.4+). `isIosNeedsInstall()` in `src/lib/push.ts` detects this
  and `ProfilePage` shows an "Add to Home Screen" hint instead of a dead
  button.
- Users who denied permission must re-allow it in browser site settings; the
  app surfaces `PUSH_DENIED`.

## 5. Troubleshooting

| Symptom | Check |
| --- | --- |
| "Push not configured" | `VITE_VAPID_PUBLIC_KEY` missing from the build |
| Events stay `PENDING` | Cron not running, or function missing VAPID secrets |
| `FAILED` events | Function logs show the push service response (410 = stale subscription) |
| No prompt on iPhone | App not installed to Home Screen |
