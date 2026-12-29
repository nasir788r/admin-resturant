const offset = 5 * 60 * 60 * 1000;
export const toLocalInput = (value) => value && !Number.isNaN(new Date(value).getTime()) ? new Date(new Date(value).getTime()+offset).toISOString().slice(0,16) : '';
export const fromLocalInput = (value) => value ? new Date(`${value}:00+05:00`).toISOString() : '';
export const addDays = (value, days) => new Date(new Date(value).getTime()+days*86400000).toISOString();
export const formatPakistan = (value) => value && !Number.isNaN(new Date(value).getTime()) ? new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true}).format(new Date(value)) : 'Not selected';
