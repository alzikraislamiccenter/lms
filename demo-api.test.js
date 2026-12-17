import { test } from 'node:test'
import assert from 'node:assert/strict'

import { demoApi, initialSchool } from './demo-api.js'

test('student name and one-time enrollment survive reload', async ()=>{
  const admin = {id:'admin',role:'admin',active:true}
  const state = initialSchool()
  state.students.push({id:'legacy',name:'Legacy',history:[]})
  const assign = {action:'enrollment',student:'legacy',course:'course-3',join:true}
  await demoApi([admin],state)(assign,admin)
  const reload = demoApi([admin],structuredClone(state))
  await assert.rejects(reload({...assign,course:'course-1'},admin),{status:403})
  await assert.rejects(reload({...assign,join:false},admin),{status:403})
  await assert.rejects(reload({action:'student',id:'legacy',name:'Changed'},admin),{status:403})
  const view = await reload({action:'view'},admin)
  assert.deepEqual(view.students,state.students)
  assert.deepEqual(view.students.at(-1).enrolled,['course-3'])
})

test('role isolation, record changes and review', async () => {
  const users = ['admin','teacher','parent','student'].map(role=>({
    id:role,username:role,role,active:true,teacherId:role==='teacher'?'teacher-1':undefined,
    links:['parent','student'].includes(role)?['1']:[]
  }))
  for (const id of ['teacher-3','teacher-5']) users.push({...users[1],id,username:id,teacherId:id})
  const handle = demoApi(users)
  async function call(key, action, fields = {}, status = 200) {
    const result = handle({action,...fields},key ? {id:key} : null)
    if (status!==200) return assert.rejects(result,{status})
    return result
  }
  const login = async key => ({...await call(key,'view'),key})
  await call('', 'view', {role:'admin'},401)
  users.push({id:'unknown',userMetadata:{roles:['admin']}})
  await call('unknown','view',{role:'admin'},403)
  users.pop()
  const a = await login('admin')
  assert.equal(a.students.length,2)
  assert.ok(a.accounts.every(x => !('password' in x)))
  const teacher = await login('teacher')
  const p = await login('parent')
  const s = await login('student')
  for (const user of [teacher,p,s]) {
    const view = await call(user.key,'view',{student:'2',role:'admin'})
    assert.deepEqual(view.students.map(x=>x.id),['1'])
    assert.ok(view.records.every(r=>r.student==='1'))
    assert.ok(!view.accounts)
    await call(user.key,'delete',{id:'1'},403)
    await call(user.key,'student',{id:'2',name:'Changed'},403)
    await call(user.key,'account',{},403)
  }
  assert.ok(!p.students[0].history && p.records.length===2 && p.records.some(r=>r.kind==='Attendance'))
  assert.ok(!s.posts && s.students[0].history.length===3)
  await call(s.key,'comment',{id:p.posts[0].id,text:'Hi'},403)
  await call(p.key,'comment',{id:p.posts[0].id,text:'Hi'})
  assert.equal((await call(a.key,'view')).posts[0].comments[0].text,'Hi')
  const mark = {kind:'Attendance', student:'1', date:'2020-02-29', value:'Absent'}
  for (const user of [p,s]) await call(user.key,'record',mark,403)
  await call(teacher.key,'record',{...mark,student:'2'},403)
  await call(a.key,'record',{...mark,date:'9999-01-01'},400)
  await call(a.key,'record',{...mark,date:'2021-02-29'},400)
  await call(a.key,'record',{...mark,value:'Late'},400)
  const saved = (await call(teacher.key,'record',mark)).records.at(-1)
  await call(a.key,'record',mark,409)
  await call(teacher.key,'record',{...mark,id:saved.id,date:'2020-02-28'},409)
  const present = {...mark,date:'2020-02-28',value:'Present'}
  await call(a.key,'record',present,400)
  const details = Object.fromEntries(['Sabak','Sabki','Manzil'].map((track,i)=>
    [track,{result:i?'Tick':'Cross',ghalti:i,atkan:0,attempts:1}]))
  for (const attempts of [-1,1.5,null]) {
    await call(teacher.key,'record',{...present,hifz:{...details,Sabki:{...details.Sabki,attempts}}},400)
  }
  await call(teacher.key,'record',{...present,hifz:details})
  const updated = await call(s.key,'view')
  assert.deepEqual(updated.records.find(r=>r.date===present.date).hifz,details)
  assert.match(updated.students[0].history[0].detail,/Sabak Cross.*Sabki Tick.*Manzil Tick/)
  await call(a.key,'record',{...present,hifz:details},409)
  for (const user of [p,s]) {
    const day = (await call(user.key,'view')).records.filter(r=>r.date===present.date)
    assert.deepEqual(day.map(r=>r.value),['Present'])
  }
  const late = {...present,date:'2020-02-27',value:'Late Coming',statusOnly:true}
  for (const user of [p,s]) await call(user.key,'record',late,403)
  await call(teacher.key,'record',late,400)
  await call(teacher.key,'record',{...late,arrivalTime:'24:01'},400)
  late.arrivalTime = '08:45'
  await call(teacher.key,'record',late)
  const previous = await call(s.key,'view')
  const locked = previous.records.find(r=>r.date===late.date)
  assert.equal(locked.arrivalTime,'08:45')
  assert.equal(locked.value,'Late Coming')
  assert.match(previous.students[0].history[0].detail,/Late Coming/)
  await call(a.key,'record',{...late,id:locked.id,arrivalTime:'09:00'},409)
  await call(a.key,'record',{...late,value:'Absent'},409)
  assert.deepEqual((await call(a.key,'view')).records.find(r=>r.id===locked.id),locked)
  const entry = {student:'1',kind:'Performance',value:'Excellent'}
  for (const user of [p,s]) await call(user.key,'record',entry,403)
  await call(teacher.key,'record',{...entry,id:a.records.at(-1).id},403)
  const id = (await call(teacher.key,'record',entry)).records.at(-1).id
  await call(teacher.key,'record',{...entry,id,value:'Updated'})
  await call(teacher.key,'request',{id,reason:' '},400)
  for (const action of ['reject','approve']) {
    const request = (await call(teacher.key,'request',{id,reason:'Duplicate'})).requests[0]
    assert.equal((await call(a.key,'notifications')).requests[0].unread,true)
    const opened = await call(a.key,'readRequests')
    assert.equal(opened.requests[0].unread,false)
    assert.ok(opened.records.some(r=>r.id===id))
    await call(teacher.key,'readRequests',{},403)
    await call(teacher.key,action,{id:request.id},403)
    const result = await call(a.key,action,{id:request.id})
    assert.equal((await call(teacher.key,'notifications')).requests[0].status,action==='reject'?'Rejected':'Approved')
    assert.equal(result.records.some(r=>r.id===id),action==='reject')
  }
  const [hifz, nazra] = a.courses
  assert.deepEqual(a.courses.map(c=>a.teachers.filter(t=>t.course===c.id).length),[2,3,0,0])
  assert.deepEqual(teacher.courses,[hifz])
  const hire = {name:'Teacher 6',contact:'03001234567',course:nazra.id,branch:2,active:false}
  for (const c of a.courses.slice(2)) await call(a.key,'addTeacher',{...hire,course:c.id},400)
  for (const branch of [undefined,0,3]) await call(a.key,'addTeacher',{...hire,branch},400)
  for (const user of [teacher,p,s]) await call(user.key,'addTeacher',hire,403)
  await call(a.key,'addTeacher',{...hire,contact:'123'},400)
  const roster = await call(a.key,'addTeacher',hire)
  assert.equal(roster.teachers.length,6)
  assert.deepEqual(roster.teachers.at(-1),{...hire,id:roster.teachers.at(-1).id})
  const assignment = {id:a.teachers[0].id,course:nazra.id}
  await call(teacher.key,'assign',assignment,403)
  await call(a.key,'assign',assignment,403)
  await call(a.key,'assign',{id:roster.teachers.at(-1).id,course:hifz.id},403)
  assert.deepEqual((await call(a.key,'view')).teachers.map(t=>t.course),[hifz.id,nazra.id,nazra.id,nazra.id,hifz.id,nazra.id])
  for (const course of ['', [nazra.id,hifz.id]]) await call(a.key,'addTeacher',{...hire,course},400)
  const lesson = {student:'1', kind:'Progress', course:hifz.id, track:'Sabak', date:'2026-12-12', value:'Page 1'}
  for (const user of [s,p]) await call(user.key,'record',lesson,403)
  await call(teacher.key,'record',{...lesson,date:'2026-02-30'},400)
  await call(teacher.key,'record',{...lesson,student:'2'},403)
  for (const track of ['Sabak','Sabki','Manzil']) await call(teacher.key,'record',{...lesson,track})
  const first = (await call(p.key,'view')).records.find(r=>r.track==='Sabak')
  await call(teacher.key,'record',{...lesson,id:first.id,value:'Page 2'})
  await call(teacher.key,'delete',{id:first.id},403)
  const q = (await call(teacher.key,'request',{id:first.id,reason:'Duplicate'})).requests[0]
  await call(a.key,'approve',{id:q.id})
  const history = (await call(s.key,'view')).students[0].history
  assert.ok(history.some(h=>h.detail.includes('Sabak · 2026-12-12 · Page 1')))
  assert.ok(history.some(h=>h.detail.includes('Sabak · 2026-12-12 · Page 2')))
  for (const assignedKey of ['teacher-3','teacher-5']) {
    const course = nazra
    const enrollment = {student:'1',course:course.id,join:true}
    const student = (await call(a.key,'student',{name:'Test',father:'Test',cnic:'12345-1234567-1',
      contact:'03001234567',emergency:'03001234567',address:'Test',branch:1,course:course.id})).students.at(-1).id
    const progress = {...lesson,student,course:course.id,track:'Progress'}
    await call(teacher.key,'enrollment',enrollment,403)
    await call(teacher.key,'record',progress,403)
    await call(a.key,'enrollment',enrollment,403)
    await call(teacher.key,'record',progress,403)
    const day = {...mark,student,date:assignedKey==='teacher-3'?'2020-03-01':'2020-03-02',value:'Present'}
    const counts = {ghalti:0,atkan:1,attempts:2}
    for (const atkan of [-1,1.5,null]) {
      await call(assignedKey,'record',{...day,courseCounts:{[course.id]:{...counts,atkan}}},400)
    }
    const dayView = await call(assignedKey,'record',{...day,courseCounts:{[course.id]:counts}})
    const attendance = dayView.records.find(r=>r.date===day.date)
    assert.deepEqual(attendance.courseCounts[course.id],{...counts,name:course.name})
    assert.ok(dayView.students.find(s=>s.id===student).history[0].detail.includes(course.name+' (Ghalti 0, Atkan 1, Attempts 2)'))
    await call(assignedKey,'record',{...day,id:attendance.id,value:'Absent'},409)

    const view = await call(assignedKey,'view')
    assert.deepEqual(view.courses,[course])
    assert.deepEqual(view.students[0].enrolled,[course.id])
    assert.ok(!JSON.stringify(view).includes('Sabki'))
    await call(assignedKey,'record',lesson,403)
    const hidden = a => a.records.find(r=>r.track==='Sabki')
    await call(assignedKey,'request',{id:hidden(await call(a.key,'view')).id,reason:'Test'},403)
    await call(assignedKey,'record',progress)
    await call(a.key,'enrollment',{...enrollment,student,join:false},403)
    assert.deepEqual((await call(assignedKey,'view')).students.find(s=>s.id===student).enrolled,[course.id])
  }
  const account = a.accounts.find(x=>x.role==='parent')
  await call(a.key,'account',{...account,links:['2']},403)
  account.links=['2']
  assert.equal((await call(p.key,'view')).students[0].id,'2')
  const other = await login('parent')
  assert.equal(other.students[0].id,'2')
  assert.deepEqual(other.courses,[nazra])
  assert.ok(other.records.every(r=>r.student==='2'))
  const enrollment = {name:'Demo',father:'Test',cnic:'12345-1234567-1',contact:'03001234567',
    emergency:'+923001234567',course:hifz.id,branch:1,address:'Demo street'}
  for (const branch of [undefined,0,3]) await call(a.key,'student',{...enrollment,branch},400)
  await call(a.key,'student',{...enrollment,cnic:'123'},400)
  await call(a.key,'student',{...enrollment,emergency:'abc'},400)
  await call('teacher-5','student',enrollment,403)
  const added = (await call(a.key,'student',enrollment)).students.at(-1)
  assert.deepEqual(added.enrolled,[hifz.id])
  assert.equal(added.admission.cnic,enrollment.cnic)
  for (const role of ['student','parent']) {
    users.find(x=>x.role===role).links=[added.id]
    const view = await login(role)
    assert.equal(view.students[0].name,'Demo')
    assert.ok(!JSON.stringify(view).includes(enrollment.cnic))
  }
  users[0].active = false
  await call(a.key,'view',{},403)
})

