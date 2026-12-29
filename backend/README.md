# Admin database setup

The admin API runs without a login screen and connects directly to PostgreSQL.

Run the additive staff/roles migration once if needed:

```powershell
npm run db:migrate --workspace backend
```
