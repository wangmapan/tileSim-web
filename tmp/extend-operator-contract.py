import json
from pathlib import Path

root = Path('bridge/contracts')
def read(name): return json.loads((root/name).read_text(encoding='utf-8'))
def write(name, value): (root/name).write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
schema = read('schemas/execution-input.schema.json')
kernel_descriptor = {'type':'object','additionalProperties':False,'properties':{'family':{'enum':['matmul','attention_prefill','attention_decode','elementwise']},'key':{'type':'string','minLength':1,'maxLength':512},**{k:{'type':'integer','minimum':1 if k!='scalar_flops' else 0,'maximum':9007199254740991} for k in ['size','scalar_flops','m','n','k','batch','blocks']}},'required':['family','key','size','scalar_flops']}
schema['$defs']['partition']['properties']['windows']['items']['properties']['resources']['additionalProperties']['oneOf'][0]['properties']['kernel']=kernel_descriptor
dense=schema['$defs']['dense']
placement={k:v for k,v in dense['properties'].items() if k in ['device_profile_id','peak_tflops','memory_bandwidth_GBps','launch_overhead_ps','device_memory_bytes','kv_capacity_bytes_per_rank']}
dense['properties']['device_placements']={'type':'object','minProperties':2,'maxProperties':2,'additionalProperties':{'type':'object','additionalProperties':False,'properties':placement,'required':list(placement)}}
def uints(value):
 if isinstance(value,dict):
  if value.get('type')=='integer' and value.get('maximum')==9007199254740991:
   minimum=value.get('minimum',0)
   value.clear(); value.update({'x-uint64':True,'anyOf':[{'type':'integer','minimum':minimum,'maximum':18446744073709551615},{'type':'string','pattern':'^(0|[1-9][0-9]{0,19})$'}]})
  else:
   for child in value.values(): uints(child)
 elif isinstance(value,list):
  for child in value: uints(child)
uints(schema)
write('schemas/execution-input.schema.json',schema)
status={'type':'object','additionalProperties':False,'properties':{'status':{'enum':['available','unavailable','not_covered','unsupported_schema']},'reason':{'type':'string'}},'required':['status','reason']}
descriptor={'$schema':'https://json-schema.org/draft/2020-12/schema','$id':'https://tilesim.local/contracts/operator-execution.schema.json','title':'OperatorExecutionDescriptor','type':'object','additionalProperties':False,'required':['schema_version','schema_set_revision','backend_identity','modes','examples','custom_inputs'],'properties':{'schema_version':{'const':'tilesim.bridge.operator_execution.v1'},'schema_set_revision':{'type':'string'},'backend_identity':{'type':'object','additionalProperties':True},'modes':{'type':'object','additionalProperties':False,'properties':{k:status for k in ['kernel_strategy','tilelang_source','execution_partition']},'required':['kernel_strategy','tilelang_source','execution_partition']},'examples':{'anyOf':[{'type':'null'},{'type':'object','additionalProperties':{'$ref':'execution-input.schema.json'}}]},'custom_inputs':{'anyOf':[{'type':'null'},{'$ref':'custom-run-inputs.schema.json'}]}}}
write('schemas/operator-execution.schema.json',descriptor)
result={'$schema':descriptor['$schema'],'$id':'https://tilesim.local/contracts/operator-validation.schema.json','title':'OperatorExecutionValidation','type':'object','additionalProperties':False,'required':['status','config_sha256','sources','evidence_records','claim_scope','cost_scope'],'properties':{'status':{'const':'available'},'config_sha256':{'type':'string'},'sources':{'type':'array','items':{'type':'object'}},'evidence_records':{'type':'integer','minimum':0},'claim_scope':{'type':'string'},'cost_scope':{'type':'string'}}}
write('schemas/operator-validation.schema.json',result)
api=read('schemas/bridge-api.schema.json'); api['properties'].update(operatorExecution={'$ref':'operator-execution.schema.json'},operatorValidation={'$ref':'operator-validation.schema.json'}); write('schemas/bridge-api.schema.json',api)
api=read('openapi.json')
for path,method,operation,response in [('/operator-execution','get','operatorExecution','OperatorExecutionDescriptor'),('/operator-execution/validate','post','validateOperatorExecution','OperatorExecutionValidation')]:
 op={'operationId':operation,'x-client-response-type':response,'responses':{'200':{'description':'CLI-backed operator execution capability/admission','content':{'application/json':{'schema':{'$ref':'./schemas/'+('operator-execution.schema.json' if method=='get' else 'operator-validation.schema.json')}}}},'default':{'$ref':'#/components/responses/Error'}}}
 if method=='post': op.update({'x-client-request-type':'CreateRunRequest','requestBody':{'required':True,'content':{'application/json':{'schema':{'$ref':'./schemas/create-run-request.schema.json'}}}}})
 api['paths'][path]={method:op}
api['x-tilesim-contract']['operator_execution']={'descriptor_endpoint':'GET /api/operator-execution','validation_endpoint':'POST /api/operator-execution/validate','request_field':'/execution_input','runtime_admission':'isolated_cli_run_and_evidence_consumption','source_lowering':'trusted_backend_ast_no_user_code_execution'}
api['x-tilesim-contract']['artifacts']['input-execution']={'file_name':'input-execution.json','report_kind':None,'schema_identities':['tilesim.bridge.execution_input_snapshot.v1'],'schema_required':True,'run_id_required':False}
api['x-tilesim-contract']['artifacts']['input-execution-partitions']={'file_name':'input-execution-partitions.json','report_kind':None,'schema_identities':['tilesim.execution_partition_program.v1'],'schema_required':True,'run_id_required':False}
write('openapi.json',api)
