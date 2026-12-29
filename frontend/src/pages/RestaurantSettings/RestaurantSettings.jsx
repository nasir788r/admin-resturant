import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/client';
import SettingsCard from './SettingsCard';
import { sections } from './sections';

export default function RestaurantSettings() {
  const navigate=useNavigate();
  const [settings,setSettings]=useState(null); const [error,setError]=useState('');
  useEffect(()=>{ let active=true; api.get('/admin/restaurant-settings').then(({data})=>{if(active)setSettings(data.data);}).catch((err)=>{if(active && err.response?.status===401) navigate('/login',{replace:true}); else if(active)setError(err.response?.data?.message || 'Could not load restaurant settings.');}); return ()=>{active=false;}; },[navigate]);
  return <div className="page-stack"><header className="page-header"><div><p className="eyebrow">Restaurant administration</p><h1>Restaurant Settings</h1></div></header>{error&&<div className="error-box" role="alert">{error}</div>}{!settings&&!error&&<div className="loading-state">Loading restaurant settings...</div>}{settings&&<div className="restaurant-settings-grid">{sections.map((section)=><SettingsCard key={section.key} section={section} settings={settings} onSaved={()=>{}}/>)}</div>}</div>;
}
