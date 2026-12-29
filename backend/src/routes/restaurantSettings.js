import express from 'express';
import { hasPermission } from '../auth/permissions.js';
import { groups, readSettings, updateSettings } from '../restaurantSettings/store.js';

export const publicSettings = express.Router();
export const adminSettings = express.Router();
const get = async (req,res,next) => { try { res.json({success:true,data:await readSettings()}); } catch(error) { next(error); } };
publicSettings.get('/', get);
adminSettings.use((req,res,next) => {
  // The current default-admin middleware has no authenticated identity.
  // Reject it rather than exposing operational controls to anonymous clients.
  if (req.authUser?.id == null) return res.status(401).json({success:false,message:'Authenticated administrator access is required.'});
  const action = req.method === 'GET' ? 'view' : 'edit';
  return hasPermission(req.authUser?.permissions, 'settings', action) ? next() : res.status(403).json({success:false,message:'You do not have permission to manage restaurant settings.'});
});
adminSettings.get('/', get);
adminSettings.put('/', async (req,res,next) => { try { res.json({success:true,data:await updateSettings(req.body)}); } catch(error) { next(error); } });
adminSettings.patch('/:group', async (req,res,next) => { try { if (!groups[req.params.group]) return res.status(404).json({success:false,message:'Settings section not found.'}); res.json({success:true,data:await updateSettings(req.body, req.params.group)}); } catch(error) { next(error); } });
