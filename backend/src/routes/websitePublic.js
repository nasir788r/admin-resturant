import express from 'express';
import pool from '../config/db.js';

const router = express.Router();
const footer = (r) => ({ restaurantDescription:r.restaurant_description,copyrightText:r.copyright_text,facebookUrl:r.facebook_url,instagramUrl:r.instagram_url,tiktokUrl:r.tiktok_url,youtubeUrl:r.youtube_url,updatedAt:r.updated_at });
const contact = (r) => ({ phone:r.phone,whatsapp:r.whatsapp,email:r.email,address:r.address,googleMapsUrl:r.google_maps_url,openingTime:r.opening_time,closingTime:r.closing_time,workingDays:r.working_days,updatedAt:r.updated_at });
const popup = (r) => ({ id:r.id,type:r.type,title:r.title,description:r.description,imageUrl:r.image_url || '',buttonText:r.button_text || '',buttonUrl:r.button_url || '',backgroundColor:r.background_color,textColor:r.text_color,descriptionColor:r.description_color,buttonColor:r.button_color,buttonTextColor:r.button_text_color,startAt:r.start_at,expiresAt:r.expires_at,isActive:r.is_active,createdAt:r.created_at,updatedAt:r.updated_at });
router.get('/footer', async (req,res,next) => { try { const {rows}=await pool.query('SELECT * FROM website_footer WHERE id=TRUE'); res.json({success:true,data:footer(rows[0])}); } catch(error){next(error);} });
router.get('/contact', async (req,res,next) => { try { const {rows}=await pool.query('SELECT * FROM website_contact WHERE id=TRUE'); res.json({success:true,data:contact(rows[0])}); } catch(error){next(error);} });
router.get('/popup', async (req,res,next) => { try { const {rows}=await pool.query("SELECT * FROM website_popups WHERE is_active=TRUE AND start_at<=NOW() AND expires_at>NOW() ORDER BY start_at ASC LIMIT 1"); res.json({success:true,data:rows[0] ? popup(rows[0]) : null}); } catch(error){next(error);} });
export default router;
