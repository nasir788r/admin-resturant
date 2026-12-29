import { useEffect, useState } from 'react';
import { Globe, MapPin } from 'lucide-react';
import api from '../../api/client';
import { toast } from '../../components/Toast/AppToaster';

const configs = {
  footer: { title:'Footer Management', icon:Globe, fields:[['restaurantDescription','Restaurant description'],['copyrightText','Copyright text'],['facebookUrl','Facebook URL'],['instagramUrl','Instagram URL'],['tiktokUrl','TikTok URL'],['youtubeUrl','YouTube URL']] },
  contact: { title:'Contact Us Management', icon:MapPin, fields:[['phone','Phone'],['whatsapp','WhatsApp'],['email','Email'],['address','Address'],['googleMapsUrl','Google Maps URL'],['openingTime','Opening time','time'],['closingTime','Closing time','time']] },
};
export default function ContentForm({ type, initial }) {
  const [draft,setDraft]=useState(initial),[saved,setSaved]=useState(initial),[saving,setSaving]=useState(false),[error,setError]=useState('');
  useEffect(()=>{setDraft(initial);setSaved(initial);},[initial]);
  const config=configs[type], Icon=config.icon, dirty=JSON.stringify(draft)!==JSON.stringify(saved);
  const save=async()=>{if(saving||!dirty)return;setSaving(true);setError('');try{const {data}=await api.put(`/admin/website/${type}`,draft);setDraft(data.data);setSaved(data.data);window.dispatchEvent(new CustomEvent('zaykaos:website-saved',{detail:{type,data:data.data}}));toast(type==='footer'?'Footer updated successfully.':'Contact information updated successfully.');}catch(e){const message=e.response?.data?.message||'Unable to save changes.';setError(message);toast(message,'error');}finally{setSaving(false);}};
  return <section className={`website-redesign ${type}`}><header><span className="settings-icon"><Icon size={19}/></span><div><h2>{config.title}</h2><p>Update the information displayed on your website.</p></div></header><div className="website-form">{config.fields.map(([key,label,inputType])=><label key={key}>{label}<input type={inputType||'text'} value={draft[key]||''} onChange={(event)=>setDraft({...draft,[key]:event.target.value})}/></label>)}</div>{type==='contact'&&<p className="settings-description">Working days: {draft.workingDays?.join(', ')||'None configured'}. Manage individual schedules in Restaurant Settings.</p>}<div className="website-preview"><small>LIVE PREVIEW</small>{type==='footer'?<><p>{draft.restaurantDescription||'Restaurant description'}</p><p>{draft.copyrightText}</p><span>{['facebookUrl','instagramUrl','tiktokUrl','youtubeUrl'].filter((key)=>draft[key]).map((key)=>key.replace('Url','')).join(' · ')}</span></>:<><strong>{draft.phone||'Phone not set'}</strong><p>{draft.email}</p><p>{draft.address}</p><span>{draft.openingTime} – {draft.closingTime}</span></>}</div>{error&&<p className="settings-error" role="alert">{error}</p>}<div className="settings-actions"><button className="primary-button" disabled={!dirty||saving} onClick={save}>{saving?'Saving...':'Save Changes'}</button>{dirty&&<button className="secondary-button" disabled={saving} onClick={()=>{setDraft(saved);setError('');}}>Cancel Changes</button>}</div></section>;
}
