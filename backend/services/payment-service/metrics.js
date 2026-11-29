const BUCKETS=[0.005,0.01,0.025,0.05,0.1,0.25,0.5,1,2.5,5];
function attachMetrics(app,service){
 const samples=new Map();let active=0;
 const esc=value=>String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,' ');
 const normalize=value=>String(value||'/').replace(/[0-9a-f]{24}/gi,':id').replace(/[0-9a-f-]{36}/gi,':id').replace(/\d+/g,':id');
 app.use((req,res,next)=>{
  if(req.path==='/metrics')return next();
  active++;const started=process.hrtime.bigint();
  res.on('finish',()=>{
   active--;const route=normalize(req.baseUrl+(req.route&&req.route.path||'/unmatched'));
   const labels=[service,req.method,route,String(res.statusCode)],key=JSON.stringify(labels);
   let value=samples.get(key);if(!value){value={count:0,sum:0,buckets:BUCKETS.map(()=>0)};samples.set(key,value)}
   const seconds=Number(process.hrtime.bigint()-started)/1e9;value.count++;value.sum+=seconds;
   for(let i=0;i<BUCKETS.length;i++)if(seconds<=BUCKETS[i])value.buckets[i]++;
  });
  next();
 });
 app.get('/metrics',(_req,res)=>{
  const quote=v=>'"'+esc(v)+'"';let out='# HELP fashion_http_requests_total Total HTTP requests\n# TYPE fashion_http_requests_total counter\n';
  for(const[k,v]of samples){const l=JSON.parse(k);out+='fashion_http_requests_total{service='+quote(l[0])+',method='+quote(l[1])+',route='+quote(l[2])+',status='+quote(l[3])+'} '+v.count+'\n'}
  out+='# HELP fashion_http_request_duration_seconds HTTP request duration in seconds\n# TYPE fashion_http_request_duration_seconds histogram\n';
  for(const[k,v]of samples){
   const l=JSON.parse(k),base='service='+quote(l[0])+',method='+quote(l[1])+',route='+quote(l[2])+',status='+quote(l[3]);
   for(let i=0;i<BUCKETS.length;i++)out+='fashion_http_request_duration_seconds_bucket{'+base+',le='+quote(BUCKETS[i])+'} '+v.buckets[i]+'\n';
   out+='fashion_http_request_duration_seconds_bucket{'+base+',le="+Inf"} '+v.count+'\nfashion_http_request_duration_seconds_sum{'+base+'} '+v.sum+'\nfashion_http_request_duration_seconds_count{'+base+'} '+v.count+'\n';
  }
  out+='# HELP fashion_http_active_requests Current active HTTP requests\n# TYPE fashion_http_active_requests gauge\nfashion_http_active_requests{service='+quote(service)+'} '+active+'\n# HELP fashion_process_uptime_seconds Process uptime in seconds\n# TYPE fashion_process_uptime_seconds gauge\nfashion_process_uptime_seconds{service='+quote(service)+'} '+process.uptime()+'\n# HELP fashion_process_resident_memory_bytes Resident memory in bytes\n# TYPE fashion_process_resident_memory_bytes gauge\nfashion_process_resident_memory_bytes{service='+quote(service)+'} '+process.memoryUsage().rss+'\n';
  res.type('text/plain; version=0.0.4; charset=utf-8').send(out);
 });
}
module.exports={attachMetrics};
