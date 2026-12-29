# Payment settings API

Run `npm run db:migrate --workspace backend`. Payment Settings uses the dashboard's existing default administrator context and does not require sign-in. The dashboard backend does not authenticate users, so network access must be restricted to trusted administrators. Set `USER_CLIENT_URL` to the user frontend origin. Mutations require an allowed `Origin` header.

`GET /api/payment-settings` is public and returns enabled methods only. Fetch the admin backend origin directly (the user frontend's existing `/api` proxy targets its own backend). `qrCodeUrl` is relative to the admin backend origin; resolve it against that origin. Responses are not cached.

```json
{"data":[{"id":"jazzcash","method":"JazzCash","accountTitle":"Example Account","accountNumber":"00000000000","bankName":"","iban":"","qrCodeUrl":"/api/payment-settings/jazzcash/qr-code","instructions":"Example instructions","isEnabled":true,"updatedAt":"2026-12-10T12:00:00.000Z"}]}
```

`GET /api/admin/payment-settings` returns all methods in the same shape. `PUT /api/admin/payment-settings/:id` accepts:

```json
{"accountTitle":"Example Account","accountNumber":"00000000000","bankName":"","iban":"","instructions":"Example instructions","isEnabled":false}
```

`POST /api/admin/payment-settings/:id/qr-code` accepts JSON `{"image":"data:image/png;base64,..."}` (PNG or JPEG, maximum 500 KB decoded). `DELETE /api/admin/payment-settings/:id/qr-code` removes it. All mutations return `{"data":{...}}` with the same method fields and write an audit entry. QR upload and removal take effect immediately; Reset resets unsaved text and toggle edits. Sample records start disabled and must be replaced before use.
