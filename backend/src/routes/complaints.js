import express from 'express';
import { randomUUID } from 'node:crypto';
import pool from '../config/db.js';
import { hasPermission } from '../auth/permissions.js';

const router = express.Router();
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const allowed = (req, action) => String(req.authUser?.role).toUpperCase() === 'ADMIN' || hasPermission(req.authUser?.permissions, 'complaints', action);
const map = (row) => ({ ...row, isRead: Boolean(row.isRead), readAt: row.readAt || null });
const select = `SELECT c.*,c.seen_at AS "readAt",(c.seen_at IS NOT NULL) AS "isRead",o.order_reference,o.total AS order_amount,o.status AS order_status,u.name AS customer_name,u.phone AS customer_phone FROM customer_complaints c LEFT JOIN "Order" o ON o.id=c.order_id LEFT JOIN "User" u ON u.id=c.customer_id`;
const userStatus = { pending: 'PENDING', in_progress: 'IN_PROGRESS', resolved: 'RESOLVED' };
const syncUserComplaint = async (complaint) => {
  try {
    await pool.query(`UPDATE "Complaint" SET "status"=$1::"ComplaintStatus","adminReply"=$2,"resolvedAt"=CASE WHEN $1='RESOLVED' THEN COALESCE("resolvedAt",NOW()) ELSE "resolvedAt" END,"updatedAt"=NOW() WHERE reference=$3`, [userStatus[complaint.status], complaint.admin_reply, complaint.complaint_reference]);
  } catch (error) { if (!['42P01', '42704'].includes(error.code)) throw error; }
};

export const importLegacyComplaints = async () => {
  try {
    const { rows } = await pool.query(`SELECT "userId","orderId",message,"createdAt" FROM "Notification" WHERE lower(title)='complaint submitted'`);
    for (const item of rows) {
      const reference = String(item.message || '').match(/CMP-[A-Z0-9-]+/i)?.[0];
      if (reference && item.userId) await pool.query(`INSERT INTO customer_complaints(id,complaint_reference,customer_id,order_id,category,subject,description,created_at,updated_at) VALUES($1,$2,$3,$4,'General','Complaint submitted',$5,COALESCE($6,NOW()),COALESCE($6,NOW())) ON CONFLICT (complaint_reference) DO NOTHING`, [randomUUID(), reference, item.userId, item.orderId || null, item.message || 'Complaint submitted.', item.createdAt || null]);
    }
  } catch (error) { if (error.code !== '42P01') throw error; }
};

router.use((req, res, next) => allowed(req, 'view') ? next() : next(fail('You do not have access to complaints.', 403)));
router.use(async (req, res, next) => { try { await importLegacyComplaints(); next(); } catch (error) { next(error); } });
router.get('/stats', async (req,res,next) => { try { const { rows } = await pool.query("SELECT COUNT(*)::int total,COUNT(*) FILTER(WHERE status='pending')::int pending,COUNT(*) FILTER(WHERE status='in_progress')::int in_progress,COUNT(*) FILTER(WHERE status='resolved')::int resolved FROM customer_complaints WHERE archived_at IS NULL"); res.json(rows[0]); } catch (e) { next(e); } });
router.get('/unread-count', async (req,res,next) => { try { const { rows } = await pool.query('SELECT COUNT(*)::int AS unread FROM customer_complaints WHERE archived_at IS NULL AND seen_at IS NULL'); res.json(rows[0]); } catch (e) { next(e); } });
router.get('/', async (req,res,next) => { try { const q=String(req.query.q||'').trim(), values=[], where=['c.archived_at IS NULL']; if(req.query.status){values.push(req.query.status);where.push(`c.status=$${values.length}`);} const days={today:0,'3days':2,'7days':6}[req.query.period]; if(days!==undefined) where.push(`(c.created_at AT TIME ZONE 'Asia/Karachi')::date BETWEEN (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date - ${days} AND (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date`); if(q){values.push(`%${q}%`);where.push(`(c.complaint_reference ILIKE $${values.length} OR o.order_reference ILIKE $${values.length} OR u.name ILIKE $${values.length} OR u.phone ILIKE $${values.length})`);} const limit=Math.min(Math.max(Number(req.query.limit)||20,1),100); values.push(limit,Math.max(Number(req.query.offset)||0,0)); const { rows }=await pool.query(`${select} WHERE ${where.join(' AND ')} ORDER BY c.created_at DESC LIMIT $${values.length-1} OFFSET $${values.length}`,values); res.json({data:rows.map(map),pagination:{limit,offset:values.at(-1)}}); } catch(e){next(e);} });
router.get('/:id', async (req,res,next) => { try { const { rows }=await pool.query(`${select} WHERE c.id=$1 AND c.archived_at IS NULL`,[req.params.id]); if(!rows[0])throw fail('Complaint not found.',404); res.json({data:map(rows[0])}); }catch(e){next(e);} });
router.post('/', async (req,res,next) => { try { if(!allowed(req,'create'))throw fail('You cannot create complaints.',403); const b=req.body||{}; if(!b.customerId||!b.category?.trim()||!b.subject?.trim()||!b.description?.trim())throw fail('Customer, category, subject and description are required.'); const { rows }=await pool.query('INSERT INTO customer_complaints(id,customer_id,order_id,category,subject,description) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[randomUUID(),b.customerId,b.orderId||null,b.category.trim(),b.subject.trim(),b.description.trim()]); res.status(201).json({data:map(rows[0])}); }catch(e){next(e);} });
router.patch('/:id/read', async (req,res,next) => { try { const { rows }=await pool.query('UPDATE customer_complaints SET seen_at=COALESCE(seen_at,NOW()),updated_at=NOW() WHERE id=$1 AND archived_at IS NULL RETURNING *,seen_at AS "readAt",TRUE AS "isRead"',[req.params.id]); if(!rows[0])throw fail('Complaint not found.',404); try { await pool.query(`UPDATE "Notification" SET "isRead"=TRUE WHERE lower(title)='complaint submitted' AND message ILIKE $1`,[`%${rows[0].complaint_reference}%`]); } catch (error) { if (error.code !== '42P01') throw error; } res.json({data:map(rows[0])}); }catch(e){next(e);} });
router.patch('/:id', async (req,res,next) => { try { if(!allowed(req,'edit'))throw fail('You cannot update complaints.',403); const b=req.body||{}; if(b.status&&!['pending','in_progress','resolved'].includes(b.status))throw fail('Unsupported complaint status.'); const { rows }=await pool.query("UPDATE customer_complaints SET status=COALESCE($1,status),admin_reply=COALESCE($2,admin_reply),replied_at=CASE WHEN $2 IS NOT NULL THEN NOW() ELSE replied_at END,resolved_at=CASE WHEN $1='resolved' THEN NOW() ELSE resolved_at END,updated_at=NOW() WHERE id=$3 AND archived_at IS NULL RETURNING *,seen_at AS \"readAt\",(seen_at IS NOT NULL) AS \"isRead\"",[b.status||null,b.reply?.trim()||null,req.params.id]); if(!rows[0])throw fail('Complaint not found.',404); await syncUserComplaint(rows[0]); res.json({data:map(rows[0])}); }catch(e){next(e);} });
export default router;
