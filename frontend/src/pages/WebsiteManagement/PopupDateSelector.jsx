import { addDays, fromLocalInput, toLocalInput } from './popupDates';

export default function PopupDateSelector({ draft, setDraft, duration, setDuration, originalStart, setImmediate }) {
  const minimum=toLocalInput(new Date());
  const startChanged=(value, publishNow=false)=>{const startAt=fromLocalInput(value);setImmediate(publishNow);setDraft((current)=>({...current,startAt,...(startAt&&duration!=='custom'?{expiresAt:addDays(startAt,Number(duration))}:{})}));};
  const durationChanged=(value)=>{setDuration(value);if(value!=='custom'&&draft.startAt)setDraft((current)=>({...current,expiresAt:addDays(current.startAt,Number(value))}));};
  const remaining = draft.expiresAt ? Math.max(0,Math.ceil((new Date(draft.expiresAt)-Date.now())/86400000)) : null;
  const expiryMin=toLocalInput(new Date(Math.max(Date.now(),new Date(draft.startAt).getTime()||0)+60000));
  return <fieldset className="popup-dates"><legend>Schedule · Asia/Karachi</legend><div className="website-form"><label>Start<input type="datetime-local" min={originalStart&&draft.startAt===originalStart?undefined:minimum} value={toLocalInput(draft.startAt)} onChange={(event)=>startChanged(event.target.value)}/></label><label>Expiry<input type="datetime-local" min={expiryMin} value={toLocalInput(draft.expiresAt)} onChange={(event)=>{setDuration('custom');setDraft((current)=>({...current,expiresAt:fromLocalInput(event.target.value)}));}}/>{remaining!==null&&<small>{remaining} day{remaining===1?'':'s'} remaining</small>}</label></div><div className="popup-duration"><button type="button" onClick={()=>startChanged(toLocalInput(new Date()),true)}>Publish now</button>{[1,3,4,7,15,30].map((days)=><button type="button" key={days} className={String(duration)===String(days)?'active':''} onClick={()=>durationChanged(String(days))}>{days} {days===1?'Day':'Days'}</button>)}<button type="button" className={duration==='custom'?'active':''} onClick={()=>durationChanged('custom')}>Custom</button></div></fieldset>;
}
