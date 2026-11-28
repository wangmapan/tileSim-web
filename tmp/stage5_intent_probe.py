import json, urllib.request, urllib.error
base='http://127.0.0.1:5173'
def get(path):
    with urllib.request.urlopen(base+path, timeout=30) as r:
        return json.load(r)
h=get('/api/health'); m=get('/api/manifest')
pages=[{'page_id':'overview','route_name':'overview','capability_ids':['overview'],'supports_run':True},{'page_id':'execution','route_name':'execution','capability_ids':['execution','run_bound'],'supports_run':True},{'page_id':'replay','route_name':'replay','capability_ids':['execution_replay','run_bound'],'supports_run':True},{'page_id':'metrics','route_name':'metrics','capability_ids':['metrics','run_bound'],'supports_run':True},{'page_id':'fabric','route_name':'fabric','capability_ids':['fabric','run_bound'],'supports_run':True},{'page_id':'attribution','route_name':'attribution','capability_ids':['attribution','run_bound'],'supports_run':True},{'page_id':'validation','route_name':'validation','capability_ids':['validation','run_bound'],'supports_run':True},{'page_id':'raw_evidence','route_name':'raw_evidence','capability_ids':['raw_evidence','run_bound'],'supports_run':True},{'page_id':'evidence_agent','route_name':'evidence_agent','capability_ids':['evidence_agent','run_bound'],'supports_run':True},{'page_id':'evidence_lab','route_name':'evidence_lab','capability_ids':['evidence_lab'],'supports_run':False},{'page_id':'design_space','route_name':'design_space','capability_ids':['design_space'],'supports_run':False},{'page_id':'history','route_name':'history','capability_ids':['history'],'supports_run':False},{'page_id':'experiment','route_name':'experiment','capability_ids':['experiment','configuration'],'supports_run':False}]
keys=['backend_revision','backend_branch','source_revision','build_revision','source_state_digest','build_state_digest','state_digests_match','versions_match','deployment_mode','deployment_ref','deployed_at']
sid='stage5-external-probe-20261105'
body={'schema_identity':'tilesim.agent_intent.request.v1','contract_revision':'2026-10-28.agent-intent.v1','session_id':sid,'user_goal':'请识别当前实验配置页是否支持自动探索部署方案','current_page':{'page_id':'experiment','route_name':'experiment','context_revision':'stage5-context-20261105','capability_ids':['experiment','configuration']},'page_catalog':pages,'run_id':None,'run_context_revision':None,'backend_identity':{k:h.get(k) for k in keys},'schema_set_revision':m['schema_set_revision'],'input_snapshot_digest':None}
req=urllib.request.Request(base+'/api/agent/intent',data=json.dumps(body,ensure_ascii=False).encode(),headers={'Content-Type':'application/json','X-TileSim-Assistant-Session':sid},method='POST')
try:
 with urllib.request.urlopen(req,timeout=180) as r: print(json.dumps(json.load(r),ensure_ascii=False))
except urllib.error.HTTPError as e:
 print(json.dumps(json.load(e),ensure_ascii=False))
