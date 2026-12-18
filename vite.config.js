import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { createApi } from './server/api.mjs'

export default defineConfig(({mode})=>{
  const env=loadEnv(mode,process.cwd(),'')
  if(mode==='development') {
    if(!env.DEV_DATABASE_URL) throw Error('Set DEV_DATABASE_URL to a separate Neon development database')
    process.env.DATABASE_URL=env.DEV_DATABASE_URL
    process.env.ZIQRA_SESSION_SECRET=env.ZIQRA_SESSION_SECRET
  }
  return {
    server:{fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**']}},
    plugins:[react(),tailwindcss(),{name:'local-api',apply:'serve',configureServer(server) {
      const api=createApi()
      server.middlewares.use('/api',async(req,res,next)=>{
        if(req.url && req.url!=='/' && req.url!=='') return next()
        try {
          let body=''
          req.setEncoding('utf8')
          for await(const chunk of req) { body+=chunk; if(body.length>512000) break }
          const origin=`http://${req.headers.host}`
          const response=await api(new Request(origin+'/api',{
            method:req.method,headers:req.headers,body:req.method==='POST'?body:undefined
          }),{ip:req.socket.remoteAddress})
          res.statusCode=response.status
          response.headers.forEach((value,key)=>res.setHeader(key,value))
          res.end(await response.text())
        } catch { res.statusCode=500; res.end('{}') }
      })
    }}]
  }
})
