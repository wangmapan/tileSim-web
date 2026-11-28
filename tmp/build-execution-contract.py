import json
from pathlib import Path

p = Path('bridge/contracts/schemas')
def obj(props, required=None, **extra):
    return dict(type='object', additionalProperties=False, properties=props, required=list(props) if required is None else required, **extra)
def s(n=512): return dict(type='string', minLength=1, maxLength=n)
def n(lo=0, hi=9007199254740991): return dict(type='integer', minimum=lo, maximum=hi)
def arr(x, lo=0, hi=1024): return dict(type='array', items=x, minItems=lo, maxItems=hi)
def enum(*x): return dict(enum=list(x))
def ref(x): return {'$ref': '#/$defs/' + x}
base = {'schema_version': {'const': 'tilesim.dense_execution.v1'}, 'model_id': s(256), 'model_revision': s(256), 'layers': n(1,256), 'hidden_size': n(1,65536), 'intermediate_size': n(1,262144), 'attention_heads': n(1,65536), 'kv_heads': n(1,65536), 'vocab_size': n(1,1048576), 'element_bytes': {'const': 2}, 'device_profile_id': s(), 'peak_tflops': {'type':'number', 'exclusiveMinimum':0, 'maximum':1000000}, 'memory_bandwidth_GBps': {'type':'number', 'exclusiveMinimum':0, 'maximum':10000000}, 'launch_overhead_ps': n(1,1000000000000), 'device_memory_bytes':n(1), 'kv_capacity_bytes_per_rank':n(1)}
base_required = list(base)
base.update(explicit_rank_execution={'type':'boolean'}, head_dim=n(1,4096), prefill_kernel_layout=enum('fused','split'), kernel_efficiency=ref('efficiency'))
eff = {'schema_version': {'const':'tilesim.kernel_efficiency.v1'}, 'compute_units':n(1,1048576), 'scalar_tflops':{'type':'number','exclusiveMinimum':0}, 'compute_efficiency':{'type':'number','exclusiveMinimum':0,'maximum':1}, 'memory_efficiency':{'type':'number','exclusiveMinimum':0,'maximum':1}, 'tile_m':n(1,4096), 'tile_n':n(1,65536), 'tile_k':n(1,65536), 'attention_tile_q':n(1,4096)}
hardware = obj({'target_profile_id':s(), 'matrix_dtype':enum('fp16','bf16','fp32'), 'compute_units':n(1,1048576), 'threads_per_unit':n(1,65536), 'blocks_per_unit':n(1,64), 'shared_bytes_per_unit':n(1,1048576), 'registers_per_unit':n(1,1048576), 'threads_per_block':n(1,1024)})
strategy = {'implementation_id':s(), 'source':enum('declared','compiler_metadata','launch_observation'), 'dtype':enum('fp16','bf16','fp32'), 'accumulator_dtype':{'const':'fp32'}, 'memory_policy':enum('reload_operands','wave_operand_reuse'), 'mapping':{'const':'output_tile_per_block'}, 'tile_m':n(1,4096), 'tile_n':n(1,65536), 'tile_k':n(1,65536), 'threads':n(32,1024), 'pipeline_stages':n(1,16), 'shared_bytes':n(0,1048576), 'registers_per_thread':n(1,255)}
strategy_required = list(strategy)
strategy.update(source_reference={'type':'string','maxLength':2048}, launch_grid=arr(n(1,1048576),3,3))
operations = {'type':'object','minProperties':1,'maxProperties':10,'propertyNames':{'pattern':'^(prefill|decode)/(norm_qkv|attention_output|norm_gate_up|activation_down|final_norm_lm_head)$'}, 'additionalProperties':obj({'view':enum('aggregate','expanded'),'strategy':obj(strategy,strategy_required)})}
args = {k:n(1,65536 if k in ['M','N','K'] else 4096) for k in ['M','N','K','block_M','block_N','block_K','threads','num_stages','sm_num']}
args.update(dtype=enum('float16','bfloat16'), accum_dtype={'const':'float'}, use_persistent_primitive={'type':'boolean'}, costs=obj({k:n(1,1000000) for k in ['copy_bytes_per_ps','compute_flops_per_ps','control_ps','epilogue_ps']}))
source = obj({'source_text':s(1048576),'arguments':obj(args),'payload_mode':enum('materialized','structure_only')})
selection = {'selection_id':s(256),'phase':enum('prefill','decode'),'operation':enum('norm_qkv','attention_output','norm_gate_up','activation_down','final_norm_lm_head'),'instances':dict(arr(s(256)),uniqueItems=True),'source':ref('source'),'output_policy':enum('operator_barrier','tile_ready_allreduce'),'output_buffer_slots':n(0,4096),'output_admission_policy':enum('direct_v1','safe_window_v1')}
selection_required = list(selection)
selection.update(rank_programs={'type':'object','minProperties':2,'maxProperties':2,'additionalProperties':ref('source')}, rank_cost_profiles_json={'type':'string','maxLength':1000000})
evidence = obj({'source_mode':{'const':'synthetic_trace'},'source_id':s(),'generation_method':s(),'calibration_level':{'const':'uncalibrated'},'allowed_claim_scope':enum('exploratory','synthetic_consistency'),'observed_fields':dict(arr(s()),uniqueItems=True),'inferred_fields':dict(arr(s()),uniqueItems=True)})
slice_ = obj({'local_partition_id':s(256),'operation_kind':s(256),'dependency_partition_ids':dict(arr(s(256)),uniqueItems=True),'completion_condition':enum('all_resources_completed','device_task_completed','collective_completed'),'token_offsets':arr(n(),2,2),'tensor_shape':arr(n(1),1,8),'tensor_offset':arr(n(),1,8),'tensor_extent':arr(n(1),1,8)})
resources = {'type':'object','minProperties':1,'maxProperties':10000,'additionalProperties':{'oneOf':[obj({'kind':{'const':'device'},'placement':s(256),'stream':s(256),'flops':n(),'memory_bytes':n()}),obj({'kind':enum('allreduce','sendrecv'),'participants':dict(arr(s(256),2),uniqueItems=True),'bytes':n(1),'chunk_bytes':n()})]}}
window = {'request_id':s(256),'phase':enum('prefill','decode'),'token_begin':n(),'token_end':n(1),'partition':obj({'schema_version':{'const':'tilesim.execution_partition.v1'},'partition_reference':s(2048),'source_kind':enum('compiler_derived','generated','observed_trace'),'evidence':evidence,'slices':arr(slice_,1,10000)}),'resources':resources}
window_required = list(window)
window['buffer_edges'] = arr(obj({'producer':s(256),'consumers':dict(arr(s(256),1),uniqueItems=True),'pool':s(256),'bytes':n(1)}))
partition = {'schema_version':{'const':'tilesim.execution_partition_program.v1'},'program_id':s(256),'model_id':s(256),'model_revision':s(256),'windows':arr(obj(window,window_required),1,4096)}
partition_required = list(partition)
partition['buffers'] = {'type':'object','maxProperties':4096,'additionalProperties':obj({'placement':s(256),'capacity_bytes':n(1)})}
props = {'mode':enum('kernel_strategy','tilelang_source','execution_partition'),'dense_execution':ref('dense'),'kernel_execution':ref('kernel'),'tilelang_model_dtype':enum('float16','bfloat16'),'tilelang_kernels':arr(obj(selection,selection_required),1,128),'execution_partition_program':ref('partition')}
modes = []
mode_fields = {'kernel_strategy':['kernel_execution'],'tilelang_source':['tilelang_kernels','tilelang_model_dtype'],'execution_partition':['execution_partition_program']}
for mode, fields in mode_fields.items():
    other = [key for values in mode_fields.values() for key in values if key not in fields]
    modes.append({'properties':{'mode':{'const':mode}}, 'required':fields, 'not':{'anyOf':[{'required':[key]} for key in other]}})
schema = {'$schema':'https://json-schema.org/draft/2020-12/schema','$id':'https://tilesim.local/contracts/execution-input.schema.json','x-tilesim-schema-identity':'tilesim.bridge.execution_input.v1','title':'ExecutionInput', **obj(props,['mode','dense_execution']), '$defs':{'dense':obj(base,base_required),'efficiency':obj(eff),'kernel':obj({'schema_version':{'const':'tilesim.kernel_execution.v1'},'hardware':hardware,'operations':operations}),'source':source,'partition':obj(partition,partition_required)}, 'oneOf':modes}
(p/'execution-input.schema.json').write_text(json.dumps(schema,indent=2)+'\n',encoding='utf-8')
f = p/'create-run-request.schema.json'
v = json.loads(f.read_text())
v['properties']['execution_input'] = {'$ref':'execution-input.schema.json'}
v['allOf'].append({'if':{'required':['execution_input']}, 'then':{'required':['custom_inputs'], 'properties':{'scenario_id':{'const':'s1_des_example'},'fidelity_policy':{'const':'des'}}, 'not':{'required':['design_space_candidates']}}})
f.write_text(json.dumps(v,indent=2)+'\n',encoding='utf-8')
