export const validPhone = value => /^(?:0|\+92)[1-9]\d{8,9}$/.test(value.replace(/[ -]/g,''))

export const fields = {
  name: 'Student Name', father: 'Father Name', cnic: 'Father CNIC',
  contact: 'Contact Number', emergency: 'Emergency Contact Number',
  course: 'Course Name', address: 'Address'
}

export function enrollmentError(values) {
  for (const [key,label] of Object.entries(fields)) {
    const value = values[key]
    if (typeof value !== 'string' || !value.trim()) return label + ' is required.'
    if (value.length > 500) return label + ' is too long.'
    if (key === 'cnic' && !/^(?:\d{13}|\d{5}-\d{7}-\d)$/.test(value))
      return 'Father CNIC must contain 13 digits, for example 12345-1234567-1.'
    if (['contact','emergency'].includes(key) && !validPhone(value))
      return label + ' must be a Pakistani phone number, for example 03001234567 or +923001234567.'
  }
  return ''
}
