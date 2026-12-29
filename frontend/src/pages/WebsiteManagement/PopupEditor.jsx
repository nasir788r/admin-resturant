import { useState } from 'react';
import { toast } from '../../components/Toast/AppToaster';
import PopupPreview from './PopupPreview';
import PopupDateSelector from './PopupDateSelector';
import { addDays } from './popupDates';

export default function PopupEditor({ initial, close, save, saving }) {
  const [draft,setDraft]=useState(()=>{if(initial.id)return initial;const startAt=new Date().toISOString();return {...initial,startAt,expiresAt:addDays(startAt,7)};});
  const [duration,setDuration]=useState(initial.id?'custom':'7'),[preview,setPreview]=useState(false),[error,setError]=useState(''),[immediate,setImmediate]=useState(!initial.id);
  const field=(key,label,type='text')=><label key={key}>{label}<input type={type} value={draft[key]||''} onChange={(e)=>setDraft({...draft,[key]:e.target.value})}/></label>;
  const submit=()=>{
    if(saving)return;
    if(!draft.title.trim()){setError('A title is required.');return;}
    const actualStart=immediate?new Date().toISOString():draft.startAt;
    const actualExpiry=immediate&&duration!=='custom'?addDays(actualStart,Number(duration)):draft.expiresAt;
    const start=new Date(actualStart).getTime(),end=new Date(actualExpiry).getTime();
    if(!Number.isFinite(end)||end<=Date.now()){setError('Please select a valid future expiry date.');toast('Please select a valid future expiry date.','error');return;}
    if(!Number.isFinite(start)||end<=start){setError('Expiry must be after the start date.');toast('Expiry must be after the start date.','error');return;}
    if(!immediate&&(!initial.id||draft.startAt!==initial.startAt)&&start<Date.now()-60000){setError('Start time cannot be in the past.');return;}
    setError('');save({...draft,startAt:actualStart,expiresAt:actualExpiry});
  };
  return <><div className="settings-modal-overlay" onMouseDown={close}><div className="popup-editor" role="dialog" aria-modal="true" onMouseDown={(e)=>e.stopPropagation()}><header><h2>{draft.id?'Edit popup':'Add new popup'}</h2><button aria-label="Close" onClick={close}>×</button></header><div className="website-form"><label>Type<select value={draft.type} onChange={(e)=>setDraft({...draft,type:e.target.value})}>{['DISCOUNT','ANNOUNCEMENT','EVENT','NOTICE'].map((type)=><option key={type}>{type}</option>)}</select></label>{field('title','Title')}{field('description','Description')}{field('imageUrl','Image URL')}{field('buttonText','Button text')}{field('buttonUrl','Button destination')}</div>{draft.imageUrl&&<img className="popup-image-preview" src={draft.imageUrl} alt="Promotional preview"/>}<p className="settings-description">Image upload is unavailable; enter an existing image URL.</p><PopupDateSelector draft={draft} setDraft={setDraft} duration={duration} setDuration={setDuration} originalStart={initial.id?initial.startAt:null} setImmediate={setImmediate}/>{error&&<p className="settings-error" role="alert">{error}</p>}<div className="settings-actions"><button className="secondary-button" onClick={()=>setPreview(true)}>Live Preview</button><button className="secondary-button" onClick={close}>Cancel</button><button className="primary-button" disabled={saving} onClick={submit}>{saving?'Saving...':'Save popup'}</button></div></div></div>{preview&&<PopupPreview popup={draft} close={()=>setPreview(false)}/>}</>;
}
