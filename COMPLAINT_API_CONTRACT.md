# Complaint API contract

## Runtime and data source

- Admin API base URL: `http://localhost:5000/api` (configured port; use the deployed admin API origin outside local development).
- User API base URL: `http://localhost:5000/api` (configured port; do not run both local servers on the same port at once).
- Both backends connect to PostgreSQL database `restaurant_db`, schema `public`.
- The admin integration stores its management projection in `customer_complaints`. The customer application reads Prisma's `Complaint` model. Admin reply/status updates are mirrored to the matching `Complaint.reference` record.

## Admin complaint endpoints

Admin endpoints are mounted by the admin backend. Its current development middleware supplies the default administrator context; production callers must use the normal protected admin deployment.

| Method | Path | Request body | Result |
| --- | --- | --- | --- |
| GET | `/api/complaints` | Query: `q`, `status`, `limit`, `offset` | `{ data: Complaint[], pagination }` |
| GET | `/api/complaints/:id` | — | `{ data: Complaint }` |
| PATCH | `/api/complaints/:id` | `{ reply?: string, status?: "pending" | "in_progress" | "resolved" }` | `{ data: Complaint }` |
| PATCH | `/api/complaints/:id/read` | — | `{ data: Complaint }` |
| GET | `/api/complaints/unread-count` | — | `{ unread: number }` |
| GET | `/api/complaints/stats` | — | `{ total, pending, in_progress, resolved }` |

There is currently no `POST /api/complaints/:id/reply` or `PATCH /api/complaints/:id/status`. Use the single existing `PATCH /api/complaints/:id` endpoint above; this avoids duplicate APIs.

Admin complaint fields use snake case: `id`, `complaint_reference`, `customer_id`, `order_id`, `category`, `subject`, `description`, `status`, `admin_reply`, `replied_at`, `resolved_at`, `created_at`, `updated_at`, `isRead`, and `readAt`. Read status is separate from workflow status.

## Authorized customer endpoint

The user backend owns this endpoint and requires an authenticated customer JWT in the `token` cookie:

| Method | Path | Query | Result |
| --- | --- | --- | --- |
| GET | `/api/complaints/my` | `page`, `limit`, `status`, `search` | `{ success: true, complaints: CustomerComplaint[], pagination }` |
| GET | `/api/complaints/:id` | — | `{ success: true, complaint: CustomerComplaint }` |
| POST | `/api/complaints` | `{ orderId?, category, subject, message }` | `{ success: true, complaint }` |

Customer-facing fields are camel case: `id`, `reference`, `orderReference`, `category`, `subject`, `message`, `status`, `adminReply`, `repliedAt`, `resolvedAt`, `createdAt`, and `updatedAt`. Status values are `PENDING`, `IN_PROGRESS`, and `RESOLVED`. `repliedAt` is the customer API's reply timestamp; `updatedAt` changes with the saved reply/status update.

## Verified response: CMP-33544761-993

Sanitized result returned by the authorized `GET /api/complaints/my` check:

```json
{
  "id": "0331e70d-6c38-448d-b803-ccf93fe18a51",
  "reference": "CMP-33544761-993",
  "orderReference": null,
  "category": "General",
  "subject": "Complaint submitted",
  "message": "CMP-33544761-993 has been submitted for review.",
  "status": "RESOLVED",
  "adminReply": "halo",
  "repliedAt": "2026-12-22T12:01:16.018Z",
  "resolvedAt": "2026-12-22T10:19:58.231Z",
  "createdAt": "2026-12-22T04:59:04.858Z",
  "updatedAt": "2026-12-22T12:01:16.018Z"
}
```
