/* global self */
import { CreateMLCEngine, prebuiltAppConfig } from './ask-runtime-0.2.89.js'

const revisions = {
  '1.7B-16': '80b3abcec6c3b3f5355dc0cc99cc4fb578f192bc',
  '1.7B-32': 'bddd4d584cabe19113f7e4ff46fd9e73b4d3dc89',
  '4B-16': 'a5c9fab855e3ccbdfed2e7e69683d75f30332161',
  '4B-32': 'b7e4eb1ba80728187fb5df44055cc1a7c32310e0',
}
let engine
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load' && !engine) {
      const adapter = await self.navigator.gpu?.requestAdapter()
      if (!adapter) throw Error('gpu')
      const precision = adapter.features.has('shader-f16') ? '16' : '32'
      const size = data.size === '4B' ? '4B' : '1.7B'
      const id = 'Qwen3-' + size + '-q4f' + precision + '_1-MLC'
      const original = prebuiltAppConfig.model_list.find(m => m.model_id === id)
      const record = { ...original, model: original.model + '/resolve/' + revisions[size+'-'+precision] + '/',
        model_lib: original.model_lib.replace('/main/', '/b8abdcc3cf23f1ad9ad72c865377d246961ffdc4/') }
      engine = await CreateMLCEngine(id, { appConfig: { model_list: [record], cacheBackend:'cache' }, logLevel:'SILENT',
        initProgressCallback: r => self.postMessage({ type:'progress', value:Math.min(100,Math.max(0,Math.round(r.progress*100))) }) })
      self.postMessage({type:'ready'})
    } else if (data.type === 'ask' && engine) {
      const response = await engine.chat.completions.create({ messages:data.messages, temperature:0.25, max_tokens:400, extra_body:{enable_thinking:false} })
      const text = response.choices[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/gi,'').trim()
      if (!text || text.includes('<think>')) throw Error('empty')
      self.postMessage({type:'answer', text})
    }
  } catch { self.postMessage({type:'failed'}) }
}
