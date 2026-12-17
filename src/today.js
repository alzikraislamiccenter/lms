const instituteDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Karachi'})
export const today = (date = new Date()) => instituteDate.format(date)
