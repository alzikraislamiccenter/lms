import { today } from './src/today.js'
import { enrollmentError, validPhone } from './src/enrollment.js'
import { randomUUID } from 'node:crypto'

const check = (ok, status = 403) => {
  if (!ok) throw Object.assign(new Error(), { status })
}
function field(value) {
  check(typeof value === 'string' && value.trim() && value.length <= 500, 400)
  return value.trim()
}



const roles = ['admin','teacher','parent','student']
const demoEnrollments = new Map([['1','course-1'],['2','course-3']])
const catalog = [
  ['course-1','Hifz-Quran',true],
  ['course-3','Nazra-Quran',true],
  ['course-4','6 years of Dars-e-Nizami',false],
  ['course-5','Huffaz Education System',false]
]

function updateCourses(state) {
  if (state.courseCatalogVersion) return
  const key = name=>name.toLowerCase().replace(/[\s-]+/g,'')
  const previous = state.courses
  const listed = catalog.map(([id,name,active])=>{
    const match = previous.find(c=>key(c.name)===key(name)) ||
      previous.find(c=>c.id===id && (id==='course-1' || (id==='course-3' && key(c.name)==='nooraniqaida')))
    return {...(match || {id:previous.some(c=>c.id===id)?randomUUID():id,
      tracks:id==='course-1'?['Sabak','Sabki','Manzil']:['Progress']}),name,active}
  })
  // Keep legacy IDs available to existing enrollments without offering them for new ones.
  const legacy = previous.filter(c=>!listed.some(l=>l.id===c.id))
    .map(c=>({...c,legacy:true,active:false}))
  state.courses = [...listed,...legacy]
  state.courseCatalogVersion = 1
}

// Keep the original profile IDs so linked accounts retain their access.
const roster = [
  ['teacher-1','Qari Syed Ubaidullah Shah','course-1','Hifz e Quran',1],
  ['teacher-3','Qari Azmatullah','course-2','Nazra Quran',1],
  ['teacher-4','Qari Mudassir','course-2','Nazra Quran',1],
  ['teacher-5','Qari Abdullah','course-3','Nazra Quran',2],
  ['teacher-2','Qari Saifullah','course-1','Hifz e Quran',2]
]

function updateDemoTeachers(state) {
  if (state.teacherRosterVersion) return
  const profiles = state.staffProfiles
  const remaining = new Set(profiles)
  const key = name=>name.trim().replace(/\s+/g,' ').toLowerCase()
  const updated = roster.map(([id,name,course,courseLabel,branch])=>{
    const demo = profiles.find(t=>t.id===id && t.name==='Teacher '+id.split('-')[1])
    const existing = profiles.find(t=>key(t.name)===key(name))
    remaining.delete(demo)
    remaining.delete(existing)
    const profile = existing || demo || {id:profiles.some(t=>t.id===id)?randomUUID():id,active:true,name}
    return {...profile,name,course,courseLabel,branch:profile.branch ?? branch}
  })
  state.staffProfiles = [...updated,...remaining]
  state.teacherRosterVersion = 1
}

export function initialSchool() {
  const students = ['Ayesha Khan', 'Ali Ahmed'].map((name, i) => ({
    id: String(i + 1), name, history: [], enrolled:[demoEnrollments.get(String(i+1))]
  }))
  const state = {staffProfiles:[],courses:[]}
  updateCourses(state)
  updateDemoTeachers(state)
  for (const t of state.staffProfiles) if (t.course==='course-2') t.course='course-3'
  const records = []
  return {students,...state,records,requests:[],
    posts:[{id:randomUUID(),text:'Welcome to the new term!',comments:[]}]}
}

export function emptySchool() {
  return {
    students: [], staffProfiles: [],
    courses: catalog.map(([id,name,active])=>({id,name,active,
      tracks:id==='course-1'?['Sabak','Sabki','Manzil']:['Progress']})),
    records: [], requests: [], posts: [], courseCatalogVersion: 1, teacherRosterVersion: 1
  }
}

export function demoApi(initialAccounts,state) {
  if (state) {
    updateDemoTeachers(state)
    updateCourses(state)
  }
  const {students,courses,staffProfiles,records,requests,posts} = state ?? initialSchool()
  // Older demo snapshots omitted enrollment. An explicit empty list means unenrolled.
  for (const student of students) {
    const course = demoEnrollments.get(student.id)
    if (student.enrolled === undefined && course && courses.some(c=>c.id===course)) {
      student.enrolled = [course]
    }
  }
  function describe(item) {
    const label = item.kind === 'Progress'
      ? [courses.find(c => c.id === item.course).name, item.track, item.date].join(' · ')
      : item.date ? item.kind + ' · ' + item.date : item.kind
    return label + ' · ' + item.value
  }
  function validatedCounts(part) {
    const {ghalti,atkan,attempts} = part || {}
    check([ghalti,atkan,attempts].every(n=>Number.isSafeInteger(n) && n>=0),400)
    return {ghalti,atkan,attempts}
  }
  function recordChange(student, action, item, scope) {
    let detail = item ? describe(item) : student.name
    const at = new Date().toISOString()
    const event = {at,action,recordDate:item?.date,kind:item?.kind ?? 'Student'}
    const parts = Object.entries(item?.courseCounts || {}).filter(([id])=>!scope || id===scope)
    for (const [course,part] of parts) {
      const info = part.name+' (Ghalti '+part.ghalti+', Atkan '+part.atkan+', Attempts '+part.attempts+')'
      student.history.unshift({course,...event,detail:detail+' · '+info})
    }
    const includeHifz = item?.hifz && (!scope || scope==='course-1')
    if (parts.length && !includeHifz) return
    if (includeHifz) {
      for (const [name,part] of Object.entries(item.hifz)) {
        detail += ' · '+name+' '+part.result+' (Ghalti '+part.ghalti+', Atkan '+part.atkan+', Attempts '+part.attempts+')'
      }
    }
    student.history.unshift({ course: includeHifz ? 'course-1' : item?.course, ...event, detail })
  }
  if (!state) for (const s of students) {
    recordChange(s, 'Enrolled')
    for (const [kind, value] of [['Attendance', 'Present'], ['Performance', 'Recitation · 90%']]) {
      const item = { id: randomUUID(), student: s.id, kind, value }
      item.date = today()
      records.push(item)
      recordChange(s, 'Added', item)
    }
  }

  return async function handle(body, identity, accounts=initialAccounts, batchRow=false) {
    const teachers = staffProfiles.concat(accounts.filter(a=>a.role==='teacher' && a.courseId)
      .map(a=>({id:a.teacherId,course:a.courseId,name:a.username,active:a.active})))
    check(identity?.id, 401)
    const user = accounts.find(a => a.id === identity.id)
    check(user,401)
    check(roles.includes(user.role) && user.active)
    const { action, id, student, kind } = body
    const { role, links } = user
    const admin = role === 'admin'
    const staff = admin || role === 'teacher'
    const teaching = role === 'teacher'
    const assignment = teaching && teachers.find(t => t.id === user.teacherId)
    const assigned = courses.find(c => (c.active || c.legacy) && c.id === assignment?.course)
    const allowed = s => admin || (teaching ? assigned && s.enrolled?.includes(assigned.id) : links.includes(s.id))
    const inScope = item => !teaching || !item.course || item.course === assigned?.id
    const find = (list, target) => {
      const item = list.find(x => x.id === target)
      check(item)
      return item
    }
    function remove(list, item) {
      list.splice(list.indexOf(item), 1)
    }
    function targetFor(target) {
      const item = records.find(r => r.id === target)
      const s = find(students, item ? item.student : target)
      check(allowed(s) && (!item || inScope(item)))
      return { s, item }
    }
    function erase(target) {
      const { s, item } = targetFor(target)
      if (item) {
        recordChange(s, 'Deleted', item)
        remove(records, item)
      } else {
        remove(students, s)
        for (const r of records.filter(r => r.student === s.id)) remove(records, r)

      }
      for (const q of requests) {
        if (q.status === 'Pending' && (q.target === target || (!item && q.student === s.id))) q.status = 'Removed'
      }
    }

    function visibleRequests() {
      return requests.filter(q => admin || (q.author === user.id && q.course === assigned?.id &&
        (students.some(s => s.id === q.student && allowed(s)) || !students.some(s => s.id === q.student))))
        .map(({readBy,...q}) => ({...q, unread: admin && q.status === 'Pending' && !readBy.includes(user.id)}))
    }

    switch (action) {
      case 'view': break
      case 'student': {
        check(staff && !id)
        const name = field(body.name)
        check([1,2].includes(body.branch) && !enrollmentError(body), 400)
        const course = find(courses, body.course)
        check(course.active && (admin || assigned === course))
        if (body.enrollmentId !== undefined) {
          check(typeof body.enrollmentId==='string' && /^[0-9a-f-]{36}$/.test(body.enrollmentId),400)
          check(!students.some(s=>s.enrollmentId===body.enrollmentId),409)
        }
        const {father, cnic, contact, emergency, address} = body
        const s = { id: randomUUID(), enrollmentId:body.enrollmentId, name, history: [], enrolled:[course.id],
          branch:body.branch, admission: {father, cnic, contact, emergency, address} }
        students.push(s)
        recordChange(s, 'Enrolled', {kind:'Course', course:course.id, value:course.name})
        break
      }
      case 'addTeacher': {
        check(admin)
        const name = field(body.name)
        const contact = field(body.contact)
        check(typeof body.course === "string" && body.course.length>0,400)
        const course = find(courses, body.course)
        check(course.active && validPhone(contact) && typeof body.active === 'boolean', 400)
        check([1,2].includes(body.branch),400)
        const teacher = {id:randomUUID(), name, contact, course:course.id, branch:body.branch, active:body.active}
        staffProfiles.push(teacher)
        teachers.push(teacher)
        break
      }
      case 'assign': check(false,403); break
      case 'course': {
        check(admin)
        const course = id ? find(courses, id) : { id: randomUUID(), active: true, tracks: ['Progress'] }
        if (typeof body.active === 'boolean') course.active = body.active
        else {
          const name = field(body.name)
          check(!courses.some(c => c !== course && c.name.toLowerCase() === name.toLowerCase()), 409)
          course.name = name
        }
        if (!id) {
          check(course.name, 400)
          courses.push(course)
        }
        break
      }
      case 'enrollment': {
        check(admin)
        const s = find(students, student)
        const course = find(courses, body.course)
        check(body.join===true && course.active && !s.enrolled?.length)
        s.enrolled = [course.id]
        recordChange(s, 'Enrolled', {kind:'Course', course:course.id, value:course.name})
        break
      }
      case 'record': {
        check(staff)
        const s = find(students, student)
        check(allowed(s) && ['Attendance', 'Performance', 'Progress'].includes(kind))
        const section = kind==='Progress' && body.sectionResult!==undefined
        let value = section ? '' : field(body.value)
        const item = id ? find(records, id) : { id: randomUUID(), student, kind }
        check(item.student === student && item.kind === kind)
        check(inScope(item))
        check(!id || !!item.sectionResult===section)
        if (kind==='Attendance' && value==='Late Coming')
          check(typeof body.arrivalTime==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(body.arrivalTime),400)
        // A retry after a lost response must not duplicate a saved history event.
        if (batchRow && section) {
          const saved = records.find(r=>r.student===student && r.kind===kind && r.date===body.date &&
            r.sectionResult && r.course===body.course && r.track===body.track)
          if (saved && inScope(saved) && (!id || saved.id===id) &&
            ['result','ghalti','atkan','attempts'].every(k=>saved.sectionResult[k]===body.sectionResult[k])) return
        }
        if (kind === 'Attendance') {
          const {date} = body
          check(['Present','Absent','Late Coming'].includes(value) && typeof date === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today() && Number.isFinite(Date.parse(date)) &&
            new Date(date).toISOString().startsWith(date), 400)
          // Always check the latest snapshot, including after a conditional write conflict.
          check(!id && !records.some(r=>r.kind===kind && r.student===student && r.date===date),409)
          const attended = value!=='Absent'
          if (body.statusOnly || !attended || (value==='Late Coming' && !body.hifz && !body.courseCounts)) {
            check(body.hifz===undefined && body.courseCounts===undefined && body.attendanceCourseId===undefined,400)
          } else {
            const hifz = courses.find(c=>c.id==='course-1')
            // A date-specific course does not grant enrollment or teacher access.
            const dayCourse = body.attendanceCourseId
            if (dayCourse !== undefined) {
              check(admin && !s.enrolled?.length)
              check(['course-1','course-2','course-3'].includes(dayCourse) &&
                courses.some(c=>c.id===dayCourse && c.active),400)
            }
            const courseIds = dayCourse ? [dayCourse] : s.enrolled
            const needsHifz = courseIds?.includes(hifz.id) && (admin || assigned===hifz)
            const extra = courses.filter(c=>['course-2','course-3'].includes(c.id) &&
              courseIds?.includes(c.id) && (admin || assigned===c))
            const counts = dayCourse ? {} : {...item.courseCounts}
            for (const course of extra) {
              counts[course.id] = {name:course.name,...validatedCounts(body.courseCounts?.[course.id])}
            }
            if (needsHifz) {
              item.hifz = Object.fromEntries(hifz.tracks.map(track=>{
                const part = body.hifz?.[track]
                check(['Tick','Cross'].includes(part?.result),400)
                return [track,{result:part.result,...validatedCounts(part)}]
              }))
            } else {
              check(body.hifz===undefined,400)
              if (dayCourse) delete item.hifz
            }
            if (dayCourse) item.attendanceCourseId = dayCourse
            if (dayCourse===hifz.id) delete item.courseCounts
            else if (extra.length) item.courseCounts = counts
          }
          if (value==='Late Coming') item.arrivalTime = body.arrivalTime
          else delete item.arrivalTime
          item.date = date
        }
        if (kind === 'Performance') {
          const date = body.date ?? item.date ?? today()
          check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
            Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date), 400)
          item.date = date
        }
        if (kind === 'Progress') {
          check(admin || body.course === assigned.id)
          const course = find(courses, body.course)
          const { track, date } = body
          check((section ? ['Sabak','Sabki','Manzil'] : course.tracks).includes(track) &&
            (!id || (item.course === course.id && item.track === track)))
          check((admin && id) || ((course.active || course.legacy) && s.enrolled?.includes(course.id)))
          check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
            Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date), 400)
          if (section) {
            check((course.active || course.legacy) && s.enrolled?.includes(course.id))
            check(date<=today() && (!id || item.date===date),400)
            const {result} = body.sectionResult || {}
            check(['Tick','Cross'].includes(result),400)
            const counts = validatedCounts(body.sectionResult)
            check(!records.some(r=>r!==item && r.sectionResult && r.student===student &&
              r.course===course.id && r.date===date && r.track===track),409)
            value = (result==='Tick'?'Yes':'No')+' · Ghalti '+counts.ghalti+' · Atkan '+counts.atkan+' · Attempts '+counts.attempts
            item.sectionResult = {result,...counts}
          }
          Object.assign(item, {course:course.id, track, date})
        }
        if (teaching && !id && kind !== 'Attendance') item.course = assigned.id
        if (kind!=='Attendance' && !section) {
          check(!records.some(r=>r!==item && r.student===student && r.kind===kind &&
            r.date===item.date && r.course===item.course && r.track===item.track && r.value===value),409)
        }
        item.updatedAt = new Date().toISOString()
        item.value = value
        if (!id) records.push(item)
        recordChange(s, id ? 'Edited' : 'Added', item, assigned?.id)
        break
      }
      case 'request': {
        check(role === 'teacher')
        const { s, item } = targetFor(id)
        check(!requests.some(q => q.target === id && q.status === 'Pending'), 409)
        requests.unshift({ readBy:[], id: randomUUID(), course: assigned.id, teacher: assignment.name, author: user.id, student: s.id,
          target: id, label: s.name + (item ? ' / ' + describe(item) : ' / Entire student'),
          reason: field(body.reason), status: 'Pending' })
        break
      }
      case 'delete':
        check(admin)
        erase(id)
        break
      case 'notifications':
        check(staff)
        return {requests: visibleRequests()}
      case 'readRequests':
        check(admin)
        for (const q of requests) if (!q.readBy.includes(user.id)) q.readBy.push(user.id)
        break
      case 'approve': case 'reject': {
        check(admin)
        const q = find(requests, id)
        check(q.status === 'Pending')
        if (action === 'approve') erase(q.target)
        q.status = action === 'approve' ? 'Approved' : 'Rejected'
        break
      }
      case 'account': check(false); break
      case 'post': case 'removePost': {
        check(admin)
        if (action === 'removePost') remove(posts, find(posts, id))
        else if (id) find(posts, id).text = field(body.text)
        else posts.unshift({ id: randomUUID(), text: field(body.text), comments: [] })
        break
      }
      case 'comment': case 'removeComment': {
        check(admin || (role === 'parent' && action === 'comment' && !body.commentId))
        const { comments } = find(posts, id)
        if (action === 'removeComment') remove(comments, find(comments, body.commentId))
        else if (body.commentId) find(comments, body.commentId).text = field(body.text)
        else comments.push({ id: randomUUID(), author: user.id, username: user.username, text: field(body.text) })
        break
      }
      default: check(false, 400)
    }
    if (batchRow) return
    return {
      role, today:today(), username: user.username,
      teachers: admin ? teachers : undefined,
      courses: teaching ? courses.filter(c => c === assigned) : courses.filter(c => admin || students.some(s => allowed(s) &&
        (s.enrolled?.includes(c.id) || records.some(r => r.student === s.id && r.course === c.id)))),
      students: students.filter(allowed).map(s => {
        if (admin) return s
        if (teaching) return {id:s.id, name:s.name, branch:s.branch, enrolled:[assigned.id], history:s.history.filter(inScope)}
        return role === 'parent' ? { id:s.id, name:s.name, enrolled:s.enrolled } : {id:s.id, name:s.name, enrolled:s.enrolled, history:s.history}
      }),
      records: records.filter(r => inScope(r) && students.some(s => s.id === r.student && allowed(s)) && (role !== 'parent' || ['Attendance','Performance','Progress'].includes(r.kind)))
        .map(r=>{
          if (!teaching || r.kind!=='Attendance') return r
          const part = r.courseCounts?.[assigned.id]
          return {...r,hifz:assigned.id==='course-1'?r.hifz:undefined,
            courseCounts:part?{[assigned.id]:part}:undefined}
        }),
      accounts: admin ? accounts : undefined,
      requests: staff ? visibleRequests() : undefined,
      posts: admin || role === 'parent' ? posts.map(p => ({ ...p, comments: p.comments.filter(c => admin || c.author === user.id) })) : undefined
    }
  }


}
