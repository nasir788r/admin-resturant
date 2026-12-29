import { Check } from 'lucide-react';
import { themes, matchTheme, colorsForTheme } from './popupThemes';

export default function PopupThemeSelector({ value, onChange }) {
  const selected=matchTheme(value);
  return <fieldset className="popup-themes"><legend>Choose a theme</legend><div className="popup-theme-grid">{themes.map((theme)=><button key={theme.name} type="button" className={`popup-theme ${selected?.name===theme.name?'selected':''}`} aria-pressed={selected?.name===theme.name} onClick={()=>onChange(colorsForTheme(theme))}><span className="popup-theme-top"><strong>{theme.name}</strong>{selected?.name===theme.name&&<Check size={16}/>}</span><span className="popup-theme-example" style={{background:theme.backgroundColor}}><b style={{color:theme.textColor}}>A little something special</b><small style={{color:theme.descriptionColor}}>A message for your guests.</small><em style={{background:theme.buttonColor,color:theme.buttonTextColor}}>Explore</em></span></button>)}</div>{!selected&&<p className="settings-description">Custom colors are preserved until you select a theme.</p>}</fieldset>;
}
