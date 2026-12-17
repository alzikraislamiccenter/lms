import { useTranslation } from './language.js'
export const DisplayDate = ({day}) => day.slice(5,7)+'/'+day.slice(8)+'/'+day.slice(0,4)

export default function DateField({date,setDate,max,label}) {
  const tr = useTranslation()
  return (
      <label className="attendance-date">
        <span>{date ? <DisplayDate day={date}/> : 'mm/dd/yyyy'}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6M17 2v6M3 10h18"/>
        </svg>
        <input type="date" aria-label={tr(label)} max={max} value={date}
          onClick={e=>e.currentTarget.showPicker?.()} onChange={e=>setDate(!max || e.target.value <= max ? e.target.value : '')}/>
      </label>
  )
}

