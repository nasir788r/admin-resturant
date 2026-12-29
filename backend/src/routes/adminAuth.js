import express from 'express';
import { randomUUID } from 'node:crypto';
import pool from '../config/db.js';
import { verifyPassword } from '../auth/passwords.js';
import { cookieName, requireRestaurantSession, sessionId } from '../middleware/restaurantSession.js';

const router = express.Router();
const attempts = new Map();
const cookieOptions = { httpOnly:true, sameSite:'strict', secure:process.env.NODE_ENV === 'production', path:'/api' };
const origins = new Set([process.env.CLIENT_URL || 'http://localhost:5174', 'http://127.0.0.1:5174']);
function checkOrigin(req,res,next) { if (!origins.has(req.get('origin'))) return res.status(403).json({success:false,message:'Invalid request origin.'}); next(); }
router.post('/login', checkOrigin, async (req,res,next) => {
  try {
    const key = req.ip; const recent = (attempts.get(key) || []).filter((time) => Date.now()-time < 15*60*1000);
    if (recent.length >= 10) return res.status(429).json({success:false,message:'Too many login attempts. Try again later.'});
    const email = String(req.body?.email || '').trim().toLowerCase(); const password = req.body?.password;
    if (!email || typeof password !== 'string' || password.length > 128) return res.status(400).json({success:false,message:'Enter an email and password.'});
    const {rows} = await pool.query('SELECT id,password_hash,is_active FROM admin_users WHERE lower(email)=$1', [email]);
    if (!rows[0]?.is_active || !(await verifyPassword(password,rows[0].password_hash))) { recent.push(Date.now()); attempts.set(key,recent); return res.status(401).json({success:false,message:'Invalid email or password.'}); }
    attempts.delete(key); const id = randomUUID();
    await pool.query("INSERT INTO admin_sessions(id,admin_user_id,expires_at,ip_address,user_agent) VALUES($1,$2,now()+interval '8 hours',$3,$4)", [id,rows[0].id,req.ip,req.get('user-agent') || null]);
    await pool.query('UPDATE admin_users SET last_login_at=now() WHERE id=$1',[rows[0].id]);
    res.cookie(cookieName,id,{...cookieOptions,maxAge:8*60*60*1000});
    return res.json({success:true,data:{authenticated:true}});
  } catch(error) { next(error); }
});
router.get('/me', requireRestaurantSession, (req,res) => res.json({success:true,data:req.authUser}));
router.post('/logout', checkOrigin, requireRestaurantSession, async (req,res,next) => { try { await pool.query('DELETE FROM admin_sessions WHERE id=$1',[sessionId(req)]); res.clearCookie(cookieName,cookieOptions); res.json({success:true,data:null}); } catch(error){next(error);} });
export default router;
