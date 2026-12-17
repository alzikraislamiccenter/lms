import { useTranslation } from './language.js'

export function BranchSelect() {
  const tr = useTranslation()
  return <label>{tr('Branch')} *
    <select className="mt-1 w-full" name="branch" required defaultValue="">
      <option value="" disabled>{tr('Select branch')}</option>
      {[1,2].map(n=><option key={n} value={n}>{tr('Branch')} {n}</option>)}
    </select>
  </label>
}

export function Branch({value}) {
  const tr = useTranslation()
  return value ? tr('Branch')+' '+value : tr('Not assigned')
}
