// Mythropiq MCP endpoint. Deploy at /mcp (see netlify.toml).
// Netlify env vars: APIFY_TOKENS (comma separated), MCP_KEY (access key clients must send as Bearer token)
const H={'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, Mcp-Session-Id, Accept','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Expose-Headers':'Mcp-Session-Id'};
const TOOLS=[
 {name:'find_leads',description:'Find Instagram business profiles for a niche and place. Returns username, followers, contact and a 0-100 score.',inputSchema:{type:'object',properties:{niche:{type:'string',description:'e.g. dental clinics'},location:{type:'string',description:'city or country'},count:{type:'number',description:'1-50, default 10'},email_only:{type:'boolean'}},required:['niche','location']},annotations:{readOnlyHint:true}},
 {name:'compare_competitors',description:'Compare followers, posts and engagement for 2-5 Instagram usernames.',inputSchema:{type:'object',properties:{usernames:{type:'array',items:{type:'string'}}},required:['usernames']},annotations:{readOnlyHint:true}},
 {name:'hashtag_trends',description:'Related hashtags and average likes for a topic, from live posts.',inputSchema:{type:'object',properties:{topic:{type:'string'}},required:['topic']},annotations:{readOnlyHint:true}}];
const ACTOR='apify~instagram-scraper';let rr=0;
async function apify(input){const T=(process.env.APIFY_TOKENS||'').split(/[\s,]+/).filter(Boolean);if(!T.length)throw new Error('APIFY_TOKENS is not set');let err;
 for(let k=0;k<T.length;k++){const t=T[(rr+k)%T.length];const r=await fetch(`https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items?token=${encodeURIComponent(t)}&format=json`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});const b=await r.text();
  if(r.ok){rr=(rr+k+1)%T.length;return JSON.parse(b)}if([401,402,403,429].includes(r.status)||/credit|limit|usage/i.test(b)){err=new Error('token '+(k+1)+' unusable ('+r.status+')');continue}throw new Error('Apify '+r.status)}
 throw err||new Error('No token worked')}
const score=x=>{let s=0;const bio=x.biography||'',em=x.businessEmail||x.publicEmail||(bio.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)||[])[0];if(em)s+=35;if(x.businessPhoneNumber)s+=10;if(x.externalUrl)s+=10;if(x.isBusinessAccount)s+=10;const f=x.followersCount||0;if(f>=1e3&&f<=1e5)s+=20;else if(f>=100)s+=8;if(x.postsCount>=20)s+=5;return{score:Math.min(100,s),email:em||''}};
const T={
 async find_leads(a){const n=Math.min(Math.max(+a.count||10,1),50),q=`${a.niche} ${a.location}`;const d=await apify({search:q,searchType:'user',searchLimit:n+5,resultsType:'details',resultsLimit:1});
  let rows=d.filter(x=>x.username).map(x=>{const s=score(x);return{username:x.username,name:x.fullName||'',followers:x.followersCount||0,email:s.email,phone:x.businessPhoneNumber||'',website:x.externalUrl||'',score:s.score}});if(a.email_only)rows=rows.filter(r=>r.email);return rows.sort((x,y)=>y.score-x.score).slice(0,n)},
 async compare_competitors(a){const u=(a.usernames||[]).slice(0,5);if(u.length<1)throw new Error('usernames is required');const d=await apify({directUrls:u.map(x=>`https://www.instagram.com/${String(x).replace(/^@/,'')}/`),resultsType:'details',resultsLimit:1});
  return d.filter(x=>x.username).map(x=>{const p=x.latestPosts||[],l=p.length?p.reduce((n,y)=>n+(y.likesCount||0),0)/p.length:0,c=p.length?p.reduce((n,y)=>n+(y.commentsCount||0),0)/p.length:0;return{username:x.username,followers:x.followersCount||0,posts:x.postsCount||0,avg_likes:Math.round(l),engagement_pct:x.followersCount?+(((l+c)/x.followersCount)*100).toFixed(2):0}})},
 async hashtag_trends(a){const t=String(a.topic||'').replace(/\s+/g,'');if(!t)throw new Error('topic is required');const d=await apify({search:t,searchType:'hashtag',resultsType:'posts',resultsLimit:40}),c={};
  d.forEach(p=>{const tags=p.hashtags||(p.caption||'').match(/#[\p{L}\d_]+/gu)||[];new Set(tags.map(x=>String(x).replace('#','').toLowerCase())).forEach(x=>{(c[x]=c[x]||{posts:0,likes:0}).posts++;c[x].likes+=p.likesCount||0})});
  return Object.entries(c).filter(([x])=>x!==t.toLowerCase()).sort((x,y)=>y[1].posts-x[1].posts).slice(0,15).map(([tag,v])=>({tag:'#'+tag,posts:v.posts,avg_likes:Math.round(v.likes/v.posts)}))}};
const ok=(id,result)=>({jsonrpc:'2.0',id,result}),er=(id,code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
exports.handler=async ev=>{
 if(ev.httpMethod==='OPTIONS')return{statusCode:204,headers:H,body:''};
 if(ev.httpMethod!=='POST')return{statusCode:405,headers:H,body:JSON.stringify(er(null,-32600,'Use POST'))};
 const key=process.env.MCP_KEY;if(!key)return{statusCode:500,headers:H,body:JSON.stringify(er(null,-32000,'MCP_KEY is not set on the server'))};
 const auth=(ev.headers.authorization||ev.headers.Authorization||'').replace(/^Bearer\s+/i,'');if(auth!==key)return{statusCode:401,headers:H,body:JSON.stringify(er(null,-32001,'Unauthorized'))};
 let m;try{m=JSON.parse(ev.body||'{}')}catch{return{statusCode:400,headers:H,body:JSON.stringify(er(null,-32700,'Invalid JSON'))}}
 const reply=o=>({statusCode:200,headers:{...H,'Mcp-Session-Id':'mythropiq'},body:JSON.stringify(o)});
 if(m.id===undefined)return{statusCode:202,headers:H,body:''};
 switch(m.method){
  case'initialize':return reply(ok(m.id,{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'mythropiq',version:'1.0.0'}}));
  case'ping':return reply(ok(m.id,{}));
  case'tools/list':return reply(ok(m.id,{tools:TOOLS}));
  case'tools/call':{const n=m.params&&m.params.name,f=T[n];if(!f)return reply(er(m.id,-32602,'Unknown tool: '+n));
   try{const r=await f(m.params.arguments||{});return reply(ok(m.id,{content:[{type:'text',text:JSON.stringify(r,null,1)}]}))}catch(e){return reply(ok(m.id,{isError:true,content:[{type:'text',text:'Error: '+e.message}]}))}}
  default:return reply(er(m.id,-32601,'Method not found: '+m.method))}};
