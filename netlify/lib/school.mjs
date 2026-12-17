import { getStore } from '@netlify/blobs'
import { demoApi, initialSchool } from '../../demo-api.js'

export function schoolStore(options={}) {
  return getStore({name:'ziqra-school',consistency:'strong',...options})
}

// Serialize overlapping writes here; conditional Blob writes guard other instances.
export function serialize(task) {
  let tail = Promise.resolve()
  return (...args)=>{
    const result = tail.then(()=>task(...args))
    tail = result.then(()=>{},()=>{})
    return result
  }
}

const write = serialize(accessSchool)

export function persistentSchool(options) {
  return (body,user,accounts) => {
    const readOnly = ['view','notifications'].includes(body.action)
    return (readOnly ? accessSchool : write)(options,body,user,accounts,readOnly)
  }
}

async function accessSchool(options,body,user,accounts,readOnly) {
    const store = schoolStore(options)
    for (let attempt=0;attempt<4;attempt++) {
      const snapshot = await store.getWithMetadata('records',{type:'json'})
      const state = snapshot?.data ?? initialSchool()
      const handle = demoApi(accounts,state)
      // Run normal row validation on one private snapshot. Only commit after every row succeeds.
      if (body.action==='saveRows') {
        const {kind,date,rows} = body
        if (!['Attendance','Progress'].includes(kind) || !Array.isArray(rows) || !rows.length)
          throw Object.assign(new Error(),{status:400})
        for (const {student,id,value,arrivalTime,course,track,sectionResult} of rows) {
          if (kind==='Progress' && !sectionResult) throw Object.assign(new Error(),{status:400})
          await handle({action:'record',kind,date,student,id,
            ...(kind==='Attendance' ? {value,arrivalTime,statusOnly:true} : {course,track,sectionResult})},user,accounts,true)
        }
      }
      const result = await handle(body.action==='saveRows' ? {action:'view'} : body,user)
      if (snapshot && readOnly) return result
      // Retry against the latest records so two simultaneous saves cannot overwrite one another.
      const condition = snapshot ? {onlyIfMatch:snapshot.etag} : {onlyIfNew:true}
      if ((await store.setJSON('records',state,condition)).modified) return result
    }
    throw Object.assign(new Error(),{status:409})
}
