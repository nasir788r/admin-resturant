import { useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, X } from 'lucide-react';

const eventName = 'zaykaos:toast';
export const toast = (message, kind = 'success') => window.dispatchEvent(new CustomEvent(eventName, { detail: { message, kind } }));
export default function AppToaster() {
  const [items,setItems] = useState([]);
  useEffect(() => {
    const show = ({detail}) => {
      const id = `${detail.kind}:${detail.message}`;
      setItems((current) => current.some((item) => item.id === id) ? current : [...current,{...detail,id}]);
      window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), detail.kind === 'error' ? 6000 : 3000);
    };
    window.addEventListener(eventName,show); return () => window.removeEventListener(eventName,show);
  },[]);
  return <div className="app-toaster" aria-live="polite">{items.map((item)=><div className={`app-toast ${item.kind}`} key={item.id}>{item.kind==='error'?<CircleAlert size={18}/>:<CheckCircle2 size={18}/>}<span>{item.message}</span><button aria-label="Dismiss notification" onClick={()=>setItems((current)=>current.filter((entry)=>entry.id!==item.id))}><X size={16}/></button></div>)}</div>;
}
